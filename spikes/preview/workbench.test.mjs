import {test} from 'node:test';
import assert from 'node:assert/strict';
import {visibleEntries,selectEntry,PAGE_SIZE} from './src/workbench.mjs';
test('one thousand files, numeric sorting, query, folders first and pagination',()=>{
  const entries=Array.from({length:1000},(_,i)=>({id:i,name:'file-'+i+'.txt',directory:false,size:i}));
  entries.push({id:1000,name:'z-folder',directory:true,size:0});
  const sorted=visibleEntries(entries,'','asc');
  assert.equal(sorted.length,1001);
  assert.equal(sorted[0].id,1000);
  assert.equal(sorted[11].id,10);
  assert.equal(sorted.slice(0,PAGE_SIZE).length,100);
  assert.equal(visibleEntries(entries,'file-12.','size')[0].id,12);
  assert.equal(visibleEntries(entries,'','size')[1].id,999);
  assert.equal(entries[0].id,0);
});
test('multi-select, toggle and range',()=>{
  const order=[10,12,9,3];
  assert.deepEqual(selectEntry([10],9,order,10,true,false),[10,12,9]);
  assert.deepEqual(selectEntry([10],12,order,10,false,true),[10,12]);
  assert.deepEqual(selectEntry([10,12],10,order,10,false,true),[12]);
  assert.deepEqual(selectEntry([10],3,order,10,false,false),[3]);
});
