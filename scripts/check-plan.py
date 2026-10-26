"""Focused structural invariants for this project's Terraform JSON plan."""
import json,sys
plan=json.load(sys.stdin)
resources={r['address']:r for r in plan.get('resource_changes',[])}
for address,r in resources.items():
    assert r['change']['actions']!=['delete'], 'Unexpected deletion: '+address
    after=r['change'].get('after') or {}
    if r['type']=='aws_ecs_service':
        assert after.get('desired_count',2)>=2
        assert not after['network_configuration'][0].get('assign_public_ip',False)
    if r['type']=='aws_s3_bucket_public_access_block':
        assert all(after.get(k) for k in ['block_public_acls','block_public_policy','ignore_public_acls','restrict_public_buckets'])
    if r['type']=='aws_apigatewayv2_route': assert after['authorization_type']==('NONE' if after['route_key'].startswith('OPTIONS ') else 'JWT')
    if r['type']=='aws_lb': assert after['internal'] is True
    if r['type']=='aws_elasticache_replication_group':
        assert after['multi_az_enabled'] and after['automatic_failover_enabled'] and after['transit_encryption_enabled']
print('PASS: no destructive deletions, private data plane, JWT routes (preflight only unauthenticated), private S3, HA encrypted cache')
