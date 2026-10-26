// image builds a static ARM64 OCI image without a Docker daemon.
// ECR authorization remains inside this process and is never printed or persisted.
package main

import (
	"archive/tar"
	"bytes"
	"context"
	"encoding/base64"
	"fmt"
	"github.com/aws/aws-sdk-go-v2/config"
	"github.com/aws/aws-sdk-go-v2/service/ecr"
	"github.com/google/go-containerregistry/pkg/authn"
	"github.com/google/go-containerregistry/pkg/name"
	v1 "github.com/google/go-containerregistry/pkg/v1"

	"github.com/google/go-containerregistry/pkg/v1/mutate"
	"github.com/google/go-containerregistry/pkg/v1/remote"
	"github.com/google/go-containerregistry/pkg/v1/tarball"
	"log"
	"os"
	"strings"
)

func main() {
	if len(os.Args) != 3 {
		log.Fatal("usage: image BINARY ECR_REFERENCE")
	}
	ctx := context.Background()
	binary, e := os.ReadFile(os.Args[1])
	if e != nil {
		log.Fatal(e)
	}
	certs, e := os.ReadFile("/etc/ssl/certs/ca-certificates.crt")
	if e != nil {
		log.Fatal(e)
	}
	var b bytes.Buffer
	tw := tar.NewWriter(&b)
	for _, f := range []struct {
		name string
		data []byte
		mode int64
	}{{"app", binary, 0755}, {"etc/ssl/certs/ca-certificates.crt", certs, 0644}} {
		if e = tw.WriteHeader(&tar.Header{Name: f.name, Mode: f.mode, Size: int64(len(f.data))}); e != nil {
			log.Fatal(e)
		}
		if _, e = tw.Write(f.data); e != nil {
			log.Fatal(e)
		}
	}
	tw.Close()
	layer, e := tarball.LayerFromReader(bytes.NewReader(b.Bytes()))
	if e != nil {
		log.Fatal(e)
	}
	baseRef, e := name.ParseReference("gcr.io/distroless/static-debian12@sha256:06c3c14b7fa252d9f4285242d2d665ce3b51f74b02d3c529464f220f2912aecb")
	if e != nil {
		log.Fatal(e)
	}
	base, e := remote.Image(baseRef, remote.WithPlatform(v1.Platform{OS: "linux", Architecture: "arm64"}))
	if e != nil {
		log.Fatal(e)
	}
	baseDigest, e := base.Digest()
	if e != nil {
		log.Fatal(e)
	}
	fmt.Println("Base image:", baseDigest.String())
	img, e := mutate.AppendLayers(base, layer)
	if e != nil {
		log.Fatal(e)
	}
	cf, e := img.ConfigFile()
	if e != nil {
		log.Fatal(e)
	}
	cf.Architecture = "arm64"
	cf.OS = "linux"
	cf.Config = v1.Config{Entrypoint: []string{"/app"}, User: "65532:65532", Env: []string{"SSL_CERT_FILE=/etc/ssl/certs/ca-certificates.crt"}}
	img, e = mutate.ConfigFile(img, cf)
	if e != nil {
		log.Fatal(e)
	}
	manifest, e := img.Manifest()
	if e != nil {
		log.Fatal(e)
	}
	finalConfig, e := img.ConfigFile()
	if e != nil {
		log.Fatal(e)
	}
	if len(manifest.Layers) != len(finalConfig.RootFS.DiffIDs) {
		log.Fatal("invalid OCI image: layers/diffIDs mismatch")
	}
	cfg, e := config.LoadDefaultConfig(ctx)
	if e != nil {
		log.Fatal(e)
	}
	token, e := ecr.NewFromConfig(cfg).GetAuthorizationToken(ctx, &ecr.GetAuthorizationTokenInput{})
	if e != nil {
		log.Fatal("ECR authorization failed")
	}
	if len(token.AuthorizationData) != 1 {
		log.Fatal("invalid ECR authorization response")
	}
	raw, e := base64.StdEncoding.DecodeString(*token.AuthorizationData[0].AuthorizationToken)
	if e != nil {
		log.Fatal("invalid authorization encoding")
	}
	pair := strings.SplitN(string(raw), ":", 2)
	if len(pair) != 2 {
		log.Fatal("invalid authorization format")
	}
	ref, e := name.ParseReference(os.Args[2])
	if e != nil {
		log.Fatal(e)
	}
	if e = remote.Write(ref, img, remote.WithAuth(&authn.Basic{Username: pair[0], Password: pair[1]}), remote.WithContext(ctx)); e != nil {
		log.Fatal(e)
	}
	hash, _ := img.Digest()
	fmt.Println(ref.Name(), hash.String())
}
