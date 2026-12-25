import test from "node:test";
import assert from "node:assert/strict";
import {createPreviewQueue} from "./src/native-queue.mjs";

test("latest selection wins while previous request is in flight", async () => {
  const seen=[];
  let unblock;
  const gate=new Promise(resolve=>{unblock=resolve});
  const request=createPreviewQueue(async name=>{
    seen.push(name);
    if(name==="sample.txt") await gate;
  });
  const a=request("sample.txt");
  await Promise.resolve();
  const b=request("sample.pdf");
  const c=request("sample.docx");
  const d=request(null);
  unblock();
  assert.deepEqual(await Promise.all([a,b,c,d]),[false,false,false,true]);
  assert.deepEqual(seen,["sample.txt",null]);
});
test("failed preview does not prevent later preview and close", async()=>{
  const seen=[];
  const request=createPreviewQueue(async name=>{
    seen.push(name);
    if(name==="sample.unknown") throw Error("test failure");
  });
  await assert.rejects(request("sample.unknown"));
  assert.equal(await request("sample.png"),true);
  assert.equal(await request(null),true);
  assert.deepEqual(seen,["sample.unknown","sample.png",null]);
});
