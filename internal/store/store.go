package store

import (
	"context"
	"edgeproxy/internal/rules"
	"encoding/json"
	"errors"
	"fmt"
	"github.com/aws/aws-sdk-go-v2/aws"
	"github.com/aws/aws-sdk-go-v2/service/dynamodb"
	"github.com/aws/aws-sdk-go-v2/service/dynamodb/types"
	"strconv"
	"time"
)

var ErrConflict = errors.New("revision conflict")
var ErrNotFound = errors.New("not found")

type Draft struct {
	Revision int          `json:"revision"`
	Based    int          `json:"based_on_version"`
	Dirty    bool         `json:"has_unpublished_changes"`
	Config   rules.Config `json:"config"`
}
type Version struct {
	Version     int          `json:"version"`
	PublishedAt string       `json:"published_at"`
	PublishedBy string       `json:"published_by"`
	Comment     string       `json:"comment"`
	Kind        string       `json:"kind"`
	RollbackOf  *int         `json:"rollback_of"`
	Active      bool         `json:"active"`
	Config      rules.Config `json:"config"`
}
type State struct {
	Draft  Draft   `json:"draft"`
	Active Version `json:"active"`
}
type DB struct {
	Client *dynamodb.Client
	Table  string
}

func key(id string) map[string]types.AttributeValue {
	return map[string]types.AttributeValue{"pk": &types.AttributeValueMemberS{Value: id}}
}
func item(id string, v any) (map[string]types.AttributeValue, error) {
	b, e := json.Marshal(v)
	if e != nil {
		return nil, e
	}
	if len(b) > 350000 {
		return nil, fmt.Errorf("configuration exceeds storage limit")
	}
	m := key(id)
	m["data"] = &types.AttributeValueMemberS{Value: string(b)}
	return m, nil
}
func (d *DB) Get(ctx context.Context, id string, v any) error {
	r, e := d.Client.GetItem(ctx, &dynamodb.GetItemInput{TableName: &d.Table, Key: key(id), ConsistentRead: aws.Bool(true)})
	if e != nil {
		return e
	}
	a, ok := r.Item["data"].(*types.AttributeValueMemberS)
	if !ok {
		return ErrNotFound
	}
	return json.Unmarshal([]byte(a.Value), v)
}
func (d *DB) Load(ctx context.Context) (State, error) {
	var s State
	e := d.Get(ctx, "state", &s)
	return s, e
}
func (d *DB) Ensure(ctx context.Context) error {
	c := rules.Default()
	v := Version{Version: 1, PublishedAt: time.Now().UTC().Format(time.RFC3339), PublishedBy: "bootstrap", Comment: "Initial configuration", Kind: "publish", Active: true, Config: c}
	s := State{Draft: Draft{Revision: 1, Based: 1, Config: c}, Active: v}
	e := d.Save(ctx, s, 0, &v)
	if errors.Is(e, ErrConflict) {
		return nil
	}
	return e
}
func (d *DB) Save(ctx context.Context, s State, old int, v *Version) error {
	m, e := item("state", s)
	if e != nil {
		return e
	}
	m["revision"] = &types.AttributeValueMemberN{Value: strconv.Itoa(s.Draft.Revision)}
	cond := "revision = :old"
	values := map[string]types.AttributeValue{":old": &types.AttributeValueMemberN{Value: strconv.Itoa(old)}}
	if old == 0 {
		cond = "attribute_not_exists(pk)"
		values = nil
	}
	writes := []types.TransactWriteItem{{Put: &types.Put{TableName: &d.Table, Item: m, ConditionExpression: &cond, ExpressionAttributeValues: values}}}
	if v != nil {
		vm, e := item(fmt.Sprintf("version#%09d", v.Version), v)
		if e != nil {
			return e
		}
		writes = append(writes, types.TransactWriteItem{Put: &types.Put{TableName: &d.Table, Item: vm, ConditionExpression: aws.String("attribute_not_exists(pk)")}})
	}
	_, e = d.Client.TransactWriteItems(ctx, &dynamodb.TransactWriteItemsInput{TransactItems: writes})
	var conflict *types.TransactionCanceledException
	if errors.As(e, &conflict) {
		for _, r := range conflict.CancellationReasons {
			if aws.ToString(r.Code) == "ConditionalCheckFailed" {
				return ErrConflict
			}
		}
	}
	return e
}
func (d *DB) List(ctx context.Context, prefix string) ([]json.RawMessage, error) {
	out := []json.RawMessage{}
	p := dynamodb.NewScanPaginator(d.Client, &dynamodb.ScanInput{TableName: &d.Table, FilterExpression: aws.String("begins_with(pk, :p)"), ExpressionAttributeValues: map[string]types.AttributeValue{":p": &types.AttributeValueMemberS{Value: prefix}}})
	for p.HasMorePages() {
		r, e := p.NextPage(ctx)
		if e != nil {
			return nil, e
		}
		for _, m := range r.Items {
			if v, ok := m["data"].(*types.AttributeValueMemberS); ok {
				out = append(out, json.RawMessage(v.Value))
			}
		}
	}
	return out, nil
}
func (d *DB) PutEphemeral(ctx context.Context, id string, v any) error {
	m, e := item(id, v)
	if e != nil {
		return e
	}
	m["expires"] = &types.AttributeValueMemberN{Value: strconv.FormatInt(time.Now().Add(24*time.Hour).Unix(), 10)}
	_, e = d.Client.PutItem(ctx, &dynamodb.PutItemInput{TableName: &d.Table, Item: m})
	return e
}
