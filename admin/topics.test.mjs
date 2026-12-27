import assert from "node:assert/strict";
import {test} from "node:test";
import {branches,moveBranch,resolveTopic} from "../src/lib/topics.ts";

test("nested paths follow the full ancestry even with identical names",()=>{
  const roots=["cloud","security"].map(id=>({id,name:id,children:[{id:"network",name:"Network"}]}));
  let last=roots[0].children[0];
  for(let i=0;i<24;i++){
    last.children=[{id:"item-"+i,name:"Item "+i}];
    last=last.children[0];
  }
  const rows=branches(roots);
  const leaf=rows.find(r=>r.node===last);
  assert.equal(leaf.names.length,26);
  assert.equal(resolveTopic(rows,leaf.key).node,last);
  assert.equal(resolveTopic(rows,undefined,"Network"),undefined);
});

test("moving a branch preserves existing post references and rejects cycles",()=>{
  const roots=[{id:"cloud",name:"Cloud",children:[{id:"network",name:"Network",children:[{id:"cni",name:"CNI"}]}]},
               {id:"lab",name:"Lab"}];
  const [cloud,network,cni,lab]=branches(roots);
  assert.equal(moveBranch(cloud,cni,roots),false);
  assert.equal(moveBranch(network,lab,roots),true);
  network.node.name="Networking";
  const row=resolveTopic(branches(roots),"cloud/network/cni");
  assert.equal(row.path,"lab/network/cni");
  assert.deepEqual(row.names,["Lab","Networking","CNI"]);
});