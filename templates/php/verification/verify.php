<?php
require __DIR__ . '/../vendor/autoload.php';
function check($ok) { if (!$ok) throw new RuntimeException('SDK contract assertion failed'); }
function client($token) {
 return new Vectali\Api\DefaultApi(new GuzzleHttp\Client(['allow_redirects'=>false,'timeout'=>260]),(new Vectali\Configuration())->setHost(getenv('VECTALI_TEST_ORIGIN'))->setAccessToken($token));
}
$c=client('test-valid');check($c->health()->getOk());check($c->getAllowance()->getApiCredits()->getAvailable()===2);
for($i=0;$i<2;$i++) {
 $result=$c->convertImage(new SplFileObject(getenv('VECTALI_TEST_IMAGE'),'rb'),'fixture-idempotency-001');
 $id=$result->getConversionId();check($result->getReusedResult()===($i===1));check($result->getAllowanceUsedThisCall()===(1-$i));
}
foreach(['svg','pdf','eps','dxf'] as $format) {
 $file=$c->getVector($id,$format);$path=$file->getPathname();check(file_get_contents($path)===pack('C*',37,80,68,70,0,128,255));unset($file);unlink($path);
}
foreach(['test-revoked'=>401,'test-rate-limit'=>429,'test-redirect'=>302] as $token=>$status) {
 try{client($token)->getAllowance();throw new RuntimeException('Expected HTTP error');}
 catch(Vectali\ApiException $e){check($e->getCode()===$status);$headers=array_change_key_case($e->getResponseHeaders());check($headers['x-vectali-request-id'][0]==='fixture-request');if($status===429)check($headers['retry-after'][0]==='20');}
}
