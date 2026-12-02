require_relative '../lib/vectali'
require 'stringio'
def check(ok)
 raise 'SDK contract assertion failed' unless ok
end
def client(token)
 Vectali::Client.new(token, base_url: ENV.fetch('VECTALI_TEST_ORIGIN'))
end
c=client('test-valid')
check(c.health.ok);check(c.get_allowance.api_credits.available==2)
id=nil
path=Pathname(ENV.fetch('VECTALI_TEST_IMAGE'));image=path.binread;stream=StringIO.new(image)
[path,image,stream].each_with_index do |input,i|
 result=c.convert(input,filename:'sticker.png',idempotency_key:'fixture-idempotency-001');id=result.conversion_id
 check(result.reused_result==(i>0));check(result.allowance_used_this_call==(i==0 ? 1 : 0))
end
check(!stream.closed?)
%w[svg pdf eps dxf].each do |format|
 check(c.download(id,format)==[37,80,68,70,0,128,255].pack('C*'))
end
{'test-revoked'=>401,'test-rate-limit'=>429,'test-redirect'=>302}.each do |token,status|
 begin;client(token).get_allowance;raise 'Expected HTTP error'
 rescue Vectali::ApiError=>e
  check(e.code==status);check(e.response_headers['x-vectali-request-id']=='fixture-request');check(e.response_headers['retry-after']=='20') if status==429
 end
end
begin;client('test-revoked').convert(image,filename:'sticker.png',idempotency_key:'fixture-idempotency-001');raise 'Expected error'
rescue Vectali::ApiError=>e;check(e.code==401);end
begin;client('test-revoked').download(id,'pdf');raise 'Expected error'
rescue Vectali::ApiError=>e;check(e.code==401);end

check(Dir.children(ENV.fetch('VECTALI_TEST_TEMP')).empty?)
