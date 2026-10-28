import json
import os
import time
import unittest
import urllib.error
from unittest.mock import patch
import server

class MCPTests(unittest.TestCase):
    def test_lists_only_read_tools(self):
        names = {t['name'] for t in server.dispatch({'method':'tools/list'})['tools']}
        self.assertEqual(names, {'get_active_rules', 'simulate_request'})
    @patch('server.api', return_value={'decision':'allowed'})
    def test_simulation_is_always_active(self, api):
        result = server.dispatch({'method':'tools/call','params':{'name':'simulate_request','arguments':{'ip':'192.0.2.1','method':'GET','path':'/'}}})
        self.assertFalse(result['isError'])
        self.assertEqual(api.call_args.args[1]['target'], 'active')
    def test_cannot_publish(self):
        with self.assertRaises(ValueError):
            server.dispatch({'method':'tools/call','params':{'name':'publish','arguments':{}}})

LOGIN = {'EDGE_ADMIN_URL': 'https://abc.execute-api.us-east-2.amazonaws.com', 'EDGE_COGNITO_CLIENT_ID': 'client', 'EDGE_USERNAME': 'viewer@example.com', 'EDGE_PASSWORD': 'secret'}

class Reply:
    def __init__(self, body): self.body = json.dumps(body).encode()
    def __enter__(self): return self
    def __exit__(self, *a): return False
    def read(self, n=-1): return self.body

def tokens(access, refresh='r1'):
    return Reply({'AuthenticationResult': {'AccessToken': access, 'RefreshToken': refresh, 'ExpiresIn': 3600}})

@patch.dict(os.environ, LOGIN, clear=True)
class SessionTests(unittest.TestCase):
    def setUp(self):
        server.SESSION.update(access='', refresh='', expires=0.0)
    def flows(self, urlopen):
        return [json.loads(c.args[0].data)['AuthFlow'] for c in urlopen.call_args_list if 'cognito-idp' in c.args[0].full_url]

    @patch('urllib.request.urlopen')
    def test_signs_in_once_and_reuses_token(self, urlopen):
        urlopen.side_effect = [tokens('a1'), Reply({'ok': 1}), Reply({'ok': 2})]
        server.api('/v1/status'); server.api('/v1/status')
        self.assertEqual(self.flows(urlopen), ['USER_PASSWORD_AUTH'])
        self.assertEqual(urlopen.call_args_list[0].args[0].full_url, 'https://cognito-idp.us-east-2.amazonaws.com/')
        self.assertEqual(urlopen.call_args_list[2].args[0].headers['Authorization'], 'Bearer a1')

    @patch('urllib.request.urlopen')
    def test_expired_token_uses_refresh_not_password(self, urlopen):
        server.SESSION.update(access='old', refresh='r1', expires=0.0)
        urlopen.side_effect = [Reply({'AuthenticationResult': {'AccessToken': 'a2', 'ExpiresIn': 3600}}), Reply({'ok': 1})]
        server.api('/v1/status')
        self.assertEqual(self.flows(urlopen), ['REFRESH_TOKEN_AUTH'])
        self.assertEqual(server.SESSION['refresh'], 'r1')

    @patch('urllib.request.urlopen')
    def test_rejected_token_signs_in_again_once(self, urlopen):
        server.SESSION.update(access='revoked', refresh='', expires=time.time() + 3600)
        denied = urllib.error.HTTPError('https://abc', 401, 'Unauthorized', {}, None)
        urlopen.side_effect = [denied, tokens('a3'), Reply({'ok': 1})]
        self.assertEqual(server.api('/v1/status'), {'ok': 1})
        self.assertEqual(self.flows(urlopen), ['USER_PASSWORD_AUTH'])

    @patch('urllib.request.urlopen')
    def test_password_change_challenge_is_an_error(self, urlopen):
        urlopen.side_effect = [Reply({'ChallengeName': 'NEW_PASSWORD_REQUIRED', 'Session': 'x'})]
        with self.assertRaises(ValueError):
            server.api('/v1/status')

    @patch.dict(os.environ, {'EDGE_PASSWORD': ''})
    def test_missing_credentials_fail_before_any_call(self):
        with patch('urllib.request.urlopen') as urlopen, self.assertRaises(ValueError):
            server.api('/v1/status')
        urlopen.assert_not_called()

if __name__ == '__main__': unittest.main()
