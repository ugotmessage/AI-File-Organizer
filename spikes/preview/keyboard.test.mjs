import test from "node:test";
import assert from "node:assert/strict";
import {transition} from "./src/keyboard.mjs";
test("space toggles, escape closes",()=>{
  const s=transition({index:1,open:false}," ",5);
  assert.deepEqual(s,{index:1,open:true});
  assert.deepEqual(transition(s,"Escape",5),{index:1,open:false});
  assert.equal(transition(s," ",5).open,false);
});
test("rapid navigation preserves preview and clamps",()=>{
  let s={index:0,open:true};
  for(let i=0;i<10;i++) s=transition(s,"ArrowDown",5);
  assert.deepEqual(s,{index:4,open:true});
  for(let i=0;i<10;i++) s=transition(s,"ArrowUp",5);
  assert.deepEqual(s,{index:0,open:true});
});
test("empty list and unrelated keys",()=>{
  assert.deepEqual(transition({index:3,open:true}," ",0),{index:0,open:false});
  const s={index:2,open:true}; assert.equal(transition(s,"a",5),s);
});
