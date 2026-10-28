package main

import (
	"context"
	"edgeproxy/internal/admin"
	"edgeproxy/internal/store"
	"github.com/aws/aws-lambda-go/lambda"
	"github.com/aws/aws-sdk-go-v2/config"
	"github.com/aws/aws-sdk-go-v2/service/dynamodb"
	"log"
	"os"
)

func main() {
	ctx := context.Background()
	c, e := config.LoadDefaultConfig(ctx)
	if e != nil {
		log.Fatal(e)
	}
	db := &store.DB{Client: dynamodb.NewFromConfig(c), Table: os.Getenv("CONFIG_TABLE")}
	if e = db.Ensure(ctx); e != nil {
		log.Fatal(e)
	}
	a := admin.API{DB: db, ReadOnlyClient: os.Getenv("MCP_CLIENT_ID")}
	lambda.Start(a.Handle)
}
