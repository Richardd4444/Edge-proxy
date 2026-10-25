import unittest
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

if __name__ == '__main__': unittest.main()
