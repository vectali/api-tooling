<?php
require __DIR__ . '/../vendor/autoload.php';
function check($ok) { if (!$ok) throw new RuntimeException('SDK contract assertion failed'); }
function client($token) { return new Vectali\Client($token, getenv('VECTALI_TEST_ORIGIN')); }
$c=client('test-valid');check($c->health()->ok);check($c->getAllowance()->freeApiConversions->remaining===2);
$path=getenv('VECTALI_TEST_IMAGE');$image=file_get_contents($path);$stream=fopen($path,'rb');
foreach([$path,$image,$stream] as $i=>$input) {
 $options=$i===0?[]:['enhance'=>'clean2x','palette'=>'#1A2B3C,#FF5500','store'=>$i===1,'removeCheckerboard'=>$i===2];
 if($i===1) $options+=['removeBackground'=>'graphic','geometricSnap'=>'cad'];
 if($i===2) $options+=['geometrySnap'=>'standard'];
 $result=$c->convertImage($input,...$options,filename:'sticker.png',idempotencyKey:'fixture-idempotency-001');
 check($result->backgroundPath->value()==='deterministic_solid' && $result->enhancePath->value()==='clean2x');
 check($result->checkerboardDetected===false);check($i===2?$result->stored===false:$result->stored===null);
 $id=$result->conversionId;check($result->svg !== "" && $result->paths === 1);check($result->reusedResult===($i>0));check($result->allowanceUsedThisCall->value()===($i===0?1:0));
}
check(is_resource($stream));fclose($stream);
foreach(['svg','pdf','eps','dxf'] as $format) check($c->download($id,$format)===pack('C*',37,80,68,70,0,128,255));
foreach(['test-revoked'=>401,'test-rate-limit'=>429,'test-redirect'=>302] as $token=>$status) {
 try{client($token)->getAllowance();throw new RuntimeException('Expected HTTP error');}
 catch(Vectali\ApiException $e){check($e->getCode()===$status);$headers=array_change_key_case($e->headers);check($headers['x-vectali-request-id'][0]==='fixture-request');if($status===429)check($headers['retry-after'][0]==='20');}
}
try{client('test-revoked')->convert($image,filename:'sticker.png',idempotencyKey:'fixture-idempotency-001');throw new RuntimeException('Expected HTTP error');}catch(Vectali\ApiException $e){check($e->getCode()===401);}
try{client('test-revoked')->download($id,'pdf');throw new RuntimeException('Expected HTTP error');}catch(Vectali\ApiException $e){check($e->getCode()===401);}

check(count(scandir(getenv('VECTALI_TEST_TEMP')))===2);
