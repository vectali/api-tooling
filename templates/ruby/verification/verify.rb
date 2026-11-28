require_relative '../lib/vectali'
def check(ok)
 raise 'SDK contract assertion failed' unless ok
end
def client(token)
 origin=URI(ENV.fetch('VECTALI_TEST_ORIGIN'))
 config=Vectali::Configuration.new
 config.scheme=origin.scheme; config.host=origin.authority; config.base_path=''; config.server_index=nil
 config.ignore_operation_servers=true; config.access_token=token; config.timeout=260
 Vectali::DefaultApi.new(Vectali::ApiClient.new(config))
end
c=client('test-valid')
check(c.health.ok);check(c.get_allowance.api_credits.available==2)
id=nil
2.times do |i|
 File.open(ENV.fetch('VECTALI_TEST_IMAGE'),'rb') do |image|
  result=c.convert_image(image,idempotency_key:'fixture-idempotency-001');id=result.conversion_id
  check(result.reused_result==(i==1));check(result.allowance_used_this_call==1-i)
 end
end
%w[svg pdf eps dxf].each do |format|
 file=c.get_vector(id,format)
 begin;check(File.binread(file.path)==[37,80,68,70,0,128,255].pack('C*'));ensure;file.close;File.unlink(file.path);end
end
{'test-revoked'=>401,'test-rate-limit'=>429,'test-redirect'=>302}.each do |token,status|
 begin;client(token).get_allowance;raise 'Expected HTTP error'
 rescue Vectali::ApiError=>e
  check(e.code==status);check(e.response_headers['x-vectali-request-id']=='fixture-request');check(e.response_headers['retry-after']=='20') if status==429
 end
end
