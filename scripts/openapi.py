"""Generate the Admin API contract without duplicating a handwritten YAML serializer."""
import json
from pathlib import Path

def obj(properties, required=None):
    return {'type':'object','properties':properties,'required':list(properties) if required is None else required}
def ref(name): return {'$ref':'#/components/schemas/'+name}
s={'type':'string'}
n={'type':'integer'}
def enum(*values): return {'type':'string','enum':list(values)}
array=lambda items:{'type':'array','items':items}
schemas={
 'IP':obj({'mode':enum('off','allowlist','denylist'),'allow':array(s),'deny':array(s)}),
 'Rate':obj({'algorithm':enum('token_bucket','sliding_window'),'key':s,'limit':{'type':'integer','minimum':1},'window_seconds':{'type':'integer','minimum':1},'burst':{'type':'integer','minimum':0},'on_store_failure':enum('fail_open','fail_closed')}),
 'Match':obj({'type':enum('exact','prefix','glob'),'pattern':s,'methods':array(enum('GET','HEAD','POST','PUT','PATCH','DELETE','OPTIONS'))},['type','pattern']),
 'Global':obj({'ip':ref('IP'),'rate_limit':ref('Rate')}),
 'PathRate':obj({'algorithm':enum('token_bucket','sliding_window'),'key':s,'limit':n,'window_seconds':n,'burst':n,'on_store_failure':enum('fail_open','fail_closed')},['key','limit','window_seconds','burst']),
 'Path':obj({'id':s,'match':ref('Match'),'priority':n,'ip':ref('IP'),'rate_limit':ref('PathRate')},['id','match']),
 'Config':obj({'global':ref('Global'),'paths':array(ref('Path'))}),
 'Draft':obj({'revision':n,'based_on_version':n,'has_unpublished_changes':{'type':'boolean'},'config':ref('Config')}),
 'Version':obj({'version':n,'published_at':s,'published_by':s,'comment':s,'kind':enum('publish','rollback'),'rollback_of':{'type':['integer','null']},'active':{'type':'boolean'},'config':ref('Config')}),
 'Comment':obj({'comment':{'type':'string','minLength':1,'maxLength':1000}}),
 'SimulationRequest':obj({'ip':s,'method':enum('GET','HEAD','POST','PUT','PATCH','DELETE','OPTIONS'),'path':s,'headers':{'type':'object','additionalProperties':s},'target':enum('active','draft')}),
 'SimulationResult':obj({'decision':enum('allowed','blocked_ip','rate_limited'),'status_code':n,'matched_rule_id':{'type':['string','null']},'shadowed_rule_ids':array(s),'evaluated_version':{'oneOf':[n,{'const':'draft'}]},'ip':obj({'source':enum('global','path'),'mode':enum('off','denylist','allowlist'),'matched_entry':{'type':['string','null']}}),'rate_limit':obj({'source':enum('global','path'),'counter_key':s,'limit':n,'window_seconds':n,'burst':n,'algorithm':s,'on_store_failure':s,'remaining':{'type':['integer','null']}}),'explanation':array(s)}),
 'Status':obj({'active_version':n,'generated_at':s,'instances':array(obj({'id':s,'availability_zone':s,'config_version':n,'last_reload_at':s,'healthy':{'type':'boolean'}})),'metrics':array(obj({'minute':s,'requests':n,'blocked_ip':n,'rate_limited':n}))}),
 'Error':obj({'message':s,'code':s,'errors':array(obj({'path':s,'message':s}))},['message'])
}
paths={}
for method,path,body,result,revision in [
 ('get','/v1/draft',None,'Draft',False),('delete','/v1/draft',None,'Draft',False),
 ('put','/v1/draft/global','Global','Draft',True),('post','/v1/draft/paths','Path','Draft',True),
 ('put','/v1/draft/paths/{id}','Path','Draft',True),('delete','/v1/draft/paths/{id}',None,'Draft',True),
 ('get','/v1/versions',None,'Version[]',False),('get','/v1/versions/{version}',None,'Version',False),
 ('post','/v1/versions','Comment','Version',True),('post','/v1/versions/{version}/rollback','Comment','Version',False),
 ('post','/v1/simulate','SimulationRequest','SimulationResult',False),('get','/v1/status',None,'Status',False)]:
    schema=array(ref('Version')) if result.endswith('[]') else ref(result)
    op={'operationId':method+'_'+path.replace('/','_').replace('{','').replace('}',''),'responses':{'200':{'description':'Success','content':{'application/json':{'schema':schema}}}}}
    for code in ['401','403','404','409','413','422','429','503']:
        op['responses'][code]={'description':'Error','content':{'application/json':{'schema':ref('Error')}}}
    if body: op['requestBody']={'required':True,'content':{'application/json':{'schema':ref(body)}}}
    parameters=[]
    if revision: parameters.append({'name':'If-Match','in':'header','required':True,'schema':s,'description':'Draft revision, optionally quoted'})
    for parameter in ['id','version']:
        if '{'+parameter+'}' in path: parameters.append({'name':parameter,'in':'path','required':True,'schema':n if parameter=='version' else s})
    if parameters: op['parameters']=parameters
    paths.setdefault(path,{})[method]=op
spec={'openapi':'3.1.0','info':{'title':'Edge Proxy Admin API','version':'1.0.0','description':'JWT access token required. edge-admin writes; edge-viewer reads and simulates. Version differences are computed by the UI from immutable version configs.'},'security':[{'cognito':[]}],'paths':paths,'components':{'securitySchemes':{'cognito':{'type':'http','scheme':'bearer','bearerFormat':'JWT'}},'schemas':schemas}}
Path('docs/openapi.json').write_text(json.dumps(spec,indent=2)+'\n')
