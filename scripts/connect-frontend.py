#!/usr/bin/env python3
"""Read Terraform's public frontend output and configure the existing Vite app."""
import json
from pathlib import Path
import sys
config=json.load(sys.stdin)
if 'frontend_config' in config:
    config=config['frontend_config']['value']
required={'VITE_API_MODE','VITE_AUTH_MODE','VITE_API_BASE_URL','VITE_COGNITO_DOMAIN','VITE_COGNITO_CLIENT_ID','VITE_COGNITO_REDIRECT_URI','VITE_COGNITO_LOGOUT_URI'}
if set(config)!=required or config['VITE_API_MODE']!='http' or config['VITE_AUTH_MODE']!='cognito':
    raise SystemExit('Invalid public frontend configuration')
for value in config.values():
    if not isinstance(value,str) or '\n' in value or '\r' in value:
        raise SystemExit('Invalid configuration value')
Path('web/admin-ui/.env.production.local').write_text('\n'.join(k+'='+v for k,v in sorted(config.items()))+'\n')
print('Configured frontend for HTTP API and Cognito (no secrets).')
