import {writeFileSync} from 'node:fs';
const ref=name=>({$ref:'#/components/schemas/'+name});
const obj=(properties,required=Object.keys(properties))=>({type:'object',properties,required});
const string={type:'string'};
const boolean={type:'boolean'};
const integer={type:'integer'};
const nullable=schema=>({anyOf:[schema,{type:'null'}]});
const array=items=>({type:'array',items});
const uuid={type:'string',format:'uuid'};
const email={type:'string',format:'email'};
const date={type:'string',format:'date-time'};
const password={type:'string',minLength:12,maxLength:128};
const token={type:'string',minLength:43,maxLength:43};
const kind={enum:['pokdarwis','umkm','guide']};
const operation={enum:['open','closed','maintenance']};
const role={enum:['tourist','pokdarwis','umkm','guide','admin']};
const money={type:'integer',minimum:0,maximum:2147483647};
const code={type:'string',pattern:'^[0-9]{6}$'};
const ok=obj({ok:boolean});
const json=schema=>({'application/json':{schema}});
const errors={};
for(const [status,description] of Object.entries({400:'Malformed request',401:'Missing, expired or revoked session',403:'Forbidden role or request origin',404:'Missing or inaccessible resource',409:'Conflicting data or version',413:'Upload too large',416:'Binary range not satisfiable',422:'Validation failed',429:'Rate limit exceeded',500:'Unexpected server failure',503:'Service unavailable'}))
  errors[status]={description,content:json(ref('Error'))};
const page=item=>obj({items:array(item),page:integer,limit:integer,hasNext:boolean});
const query=(name,schema,required=false)=>({in:'query',name,schema,required});
const paginated=[query('page',{type:'integer',minimum:1,default:1}),query('limit',{type:'integer',minimum:1,maximum:100,default:20})];
const filters=[...paginated,query('q',string),query('region',uuid),query('category',uuid),query('facility',uuid),query('maxPrice',money),query('sort',{enum:['name','price','recent']})];
const hour=obj({day:{type:'integer',minimum:1,maximum:7},opens:string,closes:string});
const cover=obj({id:uuid,alt:string,mime:string});
const item={id:uuid,slug:string,name:string,demo:boolean,price:nullable(money),latitude:nullable({type:'number',minimum:-90,maximum:90}),
  longitude:nullable({type:'number',minimum:-180,maximum:180}),region:string,category:string,operational_status:nullable(operation),status_updated_at:nullable(date),cover:nullable(cover)};
const content={
  name:{type:'string',maxLength:120},description:{type:'string',maxLength:10000},address:{type:'string',maxLength:300},region_id:uuid,category_id:uuid,
  price:nullable(money),latitude:item.latitude,longitude:item.longitude,maps_url:nullable({type:'string',format:'uri'}),
  phone:nullable({type:'string',pattern:'^\\+[1-9]\\d{7,14}$'}),whatsapp:nullable({type:'string',pattern:'^\\+[1-9]\\d{7,14}$'}),
  facilities:array(uuid),hours:array(hour),expected_edit_revision:integer
};
const applicationState={enum:['draft','submitted','under_review','returned','approved','rejected','suspended']};
const contentState={enum:['draft','pending_review','published','returned','rejected','discarded']};
const application=obj({id:uuid,organization_id:uuid,name:string,kind,description:string,status:applicationState,reason:nullable(string),updated_at:date});
const org=obj({id:uuid,name:string,kind,status:{enum:['pending','approved','suspended']}});
const notification=obj({id:uuid,message:string,created_at:date,read_at:nullable(date)});
const {expected_edit_revision: _revision,...versionContent}=content;
const version=obj({...versionContent,id:uuid,destination_id:uuid,author:uuid,edit_revision:integer,status:contentState,version:integer,updated_at:date,reason:nullable(string),media:array(obj({id:uuid,state:string,alt:string,mime:string,cover:boolean,has_captions:boolean,failure:nullable(string)}))});
const schemas={
  Error:obj({code:string,message:string,requestId:uuid,issues:array(obj({field:string,message:string}))},['code','message','requestId']),
  Ok:ok,Tokens:obj({accessToken:token,refreshToken:token}),
  Account:obj({id:uuid,email,name:string,role,roles:array(role),session_id:uuid}),
  Master:obj({id:uuid,name:string,parent_id:nullable(uuid)},['id','name']),
  Destination:obj(item),
  DestinationDetail:obj({...item,description:string,address:string,phone:content.phone,whatsapp:content.whatsapp,maps_url:content.maps_url,
    operational_reason:nullable(string),expected_open_at:nullable(date),facilities:array(string),hours:array(hour),media:array(obj({...cover.properties,cover:boolean,has_captions:boolean}))}),
  ContentInput:obj(content,['name','description','address','region_id','category_id']),
  Verification:application,Organization:org,
  DestinationVersion:version,
  DestinationWorkspace:obj({
    destination:obj({id:uuid,organization_id:uuid,published_version_id:nullable(uuid),archived_at:nullable(date),operational_status:operation,
      operational_reason:nullable(string),operational_revision:integer,expected_open_at:nullable(date)}),
    latest:version,published:nullable(version),
    history:array(obj({id:uuid,version:integer,status:contentState,reason:nullable(string),updated_at:date}))
  }),
  Analytics:obj(Object.fromEntries(['users','partners','destinations','published','views','contact_clicks'].map(key=>[key,integer]))),
  Faq:obj({id:uuid,question:string,answer:string,visible:boolean}),
  Banner:obj({id:uuid,title:string,body:string,visible:boolean}),
};
const paths={};
const methods=['get','post','patch','delete'];
function add(method,path,summary,{body,returns=ok,params=[],auth=true,binary=false,optionalBody=false}={}){
  if(!methods.includes(method))throw Error(method);
  const success=method==='post'?'201':'200';
  const pathParams=[...path.matchAll(/\{([^}]+)\}/g)].map(([,name])=>({name,in:'path',required:true,schema:name==='resource'?masterResource:name==='variant'?variant:uuid}));
  paths[path]??={};
  const response={description:binary?'Media or document bytes':'Successful operation',content:binary?
    Object.fromEntries([...mediaTypes,'image/webp','text/vtt','application/pdf'].map(type=>[type,{schema:{type:'string',format:'binary'}}])):json(returns)};
  paths[path][method]={
    operationId:method+path.split(/[\/{}-]+/).filter(Boolean).map(s=>s[0].toUpperCase()+s.slice(1)).join(''),
    tags:[path.split('/')[1]],summary,
    security:auth?[{sessionCookie:[]},{bearer:[]}]:[],
    ...(pathParams.length+params.length?{parameters:[...pathParams,...params]}:{}),
    ...(body?{requestBody:{required:!optionalBody,content:body.upload?
      Object.fromEntries(body.upload.map(type=>[type,{schema:{type:'string',format:'binary'}}])):json(body)}}:{}),
    responses:{[success]:response,...(binary?{206:response}:{}),...Object.fromEntries(Object.keys(errors).map(status=>[status,{$ref:'#/components/responses/Status'+status}]))}
  };
}
const masterResource={enum:['regions','categories','facilities','faq','banners']};
const variant={enum:['file','thumbnail','captions']};
const mediaTypes=['image/jpeg','image/png','image/webp','video/mp4'];
const credentials={email,password,role,code};
const authResult={oneOf:[ref('Ok'),ref('Tokens')]};
const native={in:'header',name:'X-Rancak-Client',schema:{enum:['native']},description:'Native clients receive bearer tokens. Web receives HttpOnly cookies.'};
add('get','/health','Liveness',{auth:false});
add('get','/health/ready','Check database migrations and private bucket',{auth:false});
for(const [route,body,returns] of [
  ['register',obj({name:string,email,password,invitation:token},['name','email','password']),ok],
  ['verify',obj({token}),ok],
  ['verify/resend',obj({email}),ok],
  ['login',obj(credentials,['email','password']),authResult],
  ['refresh',obj({refreshToken:token},[]),authResult],
  ['logout',obj({refreshToken:token},[]),ok],
  ['reset/request',obj({email}),ok],
  ['reset',obj({token,password}),ok],
  ['role',obj({role,code},['role']),authResult],
])add('post','/auth/'+route,route,{body,returns,params:['login','refresh','role'].includes(route)?[native]:[],auth:route==='role',optionalBody:['refresh','logout'].includes(route)});
add('get','/auth/me','Current profile and available roles',{returns:ref('Account')});
add('patch','/auth/me','Update account display name',{body:obj({name:string})});
add('get','/auth/mfa','Check MFA enrollment',{returns:obj({enabled:boolean})});
add('get','/auth/sessions','List active sessions',{returns:array(obj({id:uuid,role,created_at:date,expires_at:date,current:boolean}))});
add('delete','/auth/sessions/{id}','Revoke an owned session');
add('get','/public/master/{resource}','Public master data or published editorial entries',{auth:false,returns:{oneOf:[array(ref('Master')),array(ref('Faq')),array(ref('Banner'))]}});
add('get','/public/destinations','Search and filter the published catalog',{auth:false,params:filters,returns:page(ref('Destination'))});
add('get','/public/recommendations','Published and open destinations matched to optional filters',{auth:false,params:filters,returns:page(obj({...item,recommendation_reason:string}))});
const localDate={type:'string',format:'date'};
const stopInput=obj({destination_id:uuid,visit_time:string,duration_minutes:{type:'integer',minimum:1,maximum:1440},notes:string},['destination_id','visit_time','duration_minutes']);
const dayOf=stop=>obj({date:localDate,items:array(stop)});
const planHeader={name:string,start_date:localDate,end_date:localDate,notes:string};
const planInput={...planHeader,days:array(dayOf(stopInput))};
const savedPlan=obj({id:uuid,revision:integer});
const planRow={...planHeader,...savedPlan.properties};
add('get','/itineraries','List personal itineraries',{params:paginated,returns:page(obj(planRow))});
add('post','/itineraries','Create private multi-day itinerary',{body:obj(planInput,['name','start_date','end_date','days']),returns:savedPlan});
add('get','/itineraries/{id}','Read personal itinerary with current published information',{returns:obj({...planRow,days:array(dayOf(obj({...stopInput.properties,name:nullable(string),price:nullable(money),archived:boolean,status:nullable(operation)})))})});
add('patch','/itineraries/{id}','Replace personal itinerary using its current revision',{body:obj({...planInput,revision:integer},['name','start_date','end_date','days','revision']),returns:savedPlan});
add('delete','/itineraries/{id}','Delete personal itinerary');
add('get','/favorites','List published destinations saved by the current tourist',{params:paginated,returns:page(ref('Destination'))});
add('post','/favorites/{id}','Save a published destination to personal favorites');
add('delete','/favorites/{id}','Remove a destination from personal favorites');
add('get','/public/map','Pins filtered to the same published page',{auth:false,params:filters,returns:obj({...page(ref('Destination')).properties,pins:array(ref('Destination'))})});
add('get','/public/destinations/{id}','Published destination detail',{auth:false,returns:ref('DestinationDetail')});
add('post','/public/destinations/{id}/events','Record a view or available contact click',{auth:false,body:obj({kind:{enum:['view','phone','whatsapp']}})});
add('post','/public/destinations/{id}/reports','Report incorrect information, optionally with a session',{auth:false,body:obj({message:string})});
add('get','/public/media/{media}/{variant}','Read approved media from the current public version',{auth:false,binary:true});
add('get','/partner/profile','Organizations and approval status owned by the signed-in account',{returns:array(ref('Organization'))});
add('get','/partner/applications','List applications owned by the account',{returns:array(ref('Verification'))});
add('post','/partner/applications','Create a partner application draft',{body:obj({name:string,description:string,kind}),returns:obj({id:uuid,organization_id:uuid})});
add('post','/partner/invitations/accept','Accept a valid invitation addressed to the current account',{body:obj({token}),returns:obj({id:uuid,organization_id:uuid})});
const verificationDetail=obj({...application.properties,documents:array(obj({id:uuid,mime:string,size_bytes:integer}))});
add('get','/partner/applications/{id}','Read owned application and private document metadata',{returns:verificationDetail});
add('patch','/partner/applications/{id}','Edit a draft or returned application',{body:obj({name:string,description:string})});
add('post','/partner/applications/{id}/documents','Upload private proof, at most 10 MiB',{body:{upload:[...mediaTypes.slice(0,3),'application/pdf']},returns:obj({id:uuid})});
add('post','/partner/applications/{id}/submit','Submit application draft with proof');
add('get','/partner/destinations','List owned destinations',{params:paginated,returns:page(obj({id:uuid,name:string,status:contentState,reason:nullable(string),archived_at:nullable(date)}))});
add('post','/partner/destinations','Create a destination draft',{body:obj({...content,organization_id:uuid},['name','description','address','region_id','category_id','organization_id']),returns:obj({id:uuid,version_id:uuid})});
add('get','/partner/destinations/{id}','Read private draft, history and public version',{returns:ref('DestinationWorkspace')});
add('patch','/partner/destinations/{id}','Save a draft or create a revision',{body:ref('ContentInput'),returns:obj({id:uuid,version_id:uuid})});
add('delete','/partner/destinations/{id}/draft','Discard a private draft without changing the public revision');
add('get','/partner/destinations/{id}/versions/{version}','Read an owned historical version',{returns:ref('DestinationVersion')});
add('post','/partner/destinations/{id}/submit','Submit the active draft for review');
add('patch','/partner/destinations/{id}/status','Publish operational status with optimistic concurrency',{body:obj({status:operation,reason:nullable(string),expectedOpenAt:nullable(date),revision:integer},['status','revision']),returns:obj({operational_revision:integer,status_updated_at:date})});
add('post','/partner/destinations/{id}/media','Upload private draft media for processing',{body:{upload:mediaTypes},params:[query('alt',string,true),query('cover',{enum:['true','false']}),query('captions',string)],returns:obj({id:uuid,state:string})});
add('delete','/partner/destinations/{id}/media/{media}','Remove media from an editable draft');
add('get','/partner/destinations/{id}/media/{media}/{variant}','Read processed draft media scoped to the owner or admin',{binary:true});
add('post','/admin/invitations','Email a one-time partner invitation',{body:obj({email,kind}),returns:obj({id:uuid})});
add('get','/admin/verifications','List verification requests',{params:[...paginated,query('status',applicationState)],returns:page(obj({id:uuid,name:string,kind,status:applicationState,updated_at:date}))});
add('get','/admin/verifications/{id}','Review verification and private proof metadata',{returns:verificationDetail});
add('get','/admin/verifications/{id}/documents/{doc}','Download private verification proof and audit access',{binary:true});
add('post','/admin/verifications/{id}/decision','Change verification state with audit and notification',{body:obj({status:{enum:['under_review','returned','rejected','approved','suspended']},reason:string},['status'])});
add('get','/admin/content','List current revisions and review queue',{params:[...paginated,query('status',contentState),query('q',string),query('archived',{enum:['true','false']})],returns:page(obj({id:uuid,version_id:uuid,version:integer,name:string,status:contentState,organization:string,reason:nullable(string),archived_at:nullable(date)}))});
add('get','/admin/content/{id}','Read review preview with previous public version',{returns:ref('DestinationWorkspace')});
add('post','/admin/content/{id}/decision','Atomically decide a revision and every pending media item',{body:obj({version_id:uuid,status:{enum:['published','returned','rejected']},reason:string,media:array(obj({id:uuid,approve:boolean}))},['version_id','status'])});
add('post','/admin/content/{id}/archive','Archive a destination and remove it from public reads',{body:obj({reason:string})});
const search=[...paginated,query('q',string)];
add('get','/admin/users','Search account and role records',{params:search,returns:page(obj({id:uuid,email,name:string,roles:array(role),verified_at:nullable(date),suspended_at:nullable(date),created_at:date}))});
add('patch','/admin/users/{id}','Change suspension or approved partner role',{body:obj({suspended:boolean,role:kind,enabled:boolean,reason:string},['reason'])});
add('get','/admin/organizations','Search partner organizations',{params:search,returns:page(obj({...org.properties,verification_id:uuid,destinations:integer}))});
const masterInput={oneOf:[obj({name:string,parent_id:nullable(uuid)},['name']),obj({question:string,answer:string,visible:boolean},['question','answer']),obj({title:string,body:string,visible:boolean},['title','body'])]};
const masterOutput={oneOf:[ref('Master'),ref('Faq'),ref('Banner')]};
add('get','/admin/master/{resource}','List master or editorial records',{returns:array(masterOutput)});
add('post','/admin/master/{resource}','Create master or editorial record',{body:masterInput,returns:masterOutput});
add('patch','/admin/master/{resource}/{id}','Edit master or editorial record',{body:masterInput,returns:masterOutput});
add('delete','/admin/master/{resource}/{id}','Remove an unreferenced master or editorial record');
const reportState={enum:['open','resolved','dismissed']};
add('get','/admin/reports','List submitted destination reports',{params:[...paginated,query('status',reportState)],returns:page(obj({id:uuid,user_id:nullable(uuid),destination_id:uuid,message:string,status:reportState,resolution:nullable(string),destination:nullable(string),created_at:date}))});
add('patch','/admin/reports/{id}','Resolve or dismiss an open report',{body:obj({status:{enum:['resolved','dismissed']},resolution:string})});
add('get','/admin/audit','Read append-only audit records',{params:search,returns:page(obj({id:string,actor:nullable(uuid),action:string,resource_id:uuid,detail:{type:'object',additionalProperties:true},created_at:date}))});
add('get','/notifications','Read own notifications',{params:paginated,returns:obj({...page(notification).properties,unread:integer})});
add('patch','/notifications/{id}','Mark an owned notification as read');
add('get','/analytics/summary','Read real counts scoped to an approved organization or admin',{params:[query('organization',uuid)],returns:ref('Analytics')});

writeFileSync(new URL('openapi.json',import.meta.url),JSON.stringify({
  openapi:'3.1.0',info:{title:'Rancak Trip',version:'3.0.0',description:'Stage 1. JSON times use ISO UTC. Cookie writes require an allowed Origin. Status 403 protects roles; resource scope returns 404.'},
  servers:[{url:'/v3'}],paths,components:{schemas,responses:Object.fromEntries(Object.entries(errors).map(([status,response])=>['Status'+status,response])),securitySchemes:{
    sessionCookie:{type:'apiKey',in:'cookie',name:'rt_access'},bearer:{type:'http',scheme:'bearer'}
  }}
},null,2)+'\n');
