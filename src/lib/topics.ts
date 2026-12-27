export type Topic = {
  id: string;
  name: string;
  theme?: string;
  children?: Topic[];
  // A moved branch keeps its original Markdown key, including the keys below it.
  key?: string;
};
export type Branch = {
  node: Topic;
  siblings: Topic[];
  key: string;
  parent?: Branch;
  names: string[];
  path: string;
};

export function branches(roots: Topic[]): Branch[] {
  const stack: Branch[] = [], result: Branch[] = [];
  function push(items: Topic[], parent?: Branch) {
    for(let i=items.length-1;i>=0;i--) {
      const node=items[i];
      stack.push({node, siblings:items, parent,
        key:node.key ?? (parent ? parent.key + "/" : "") + node.id,
        path:(parent ? parent.path + "/" : "") + node.id,
        names:[...(parent?.names ?? []),node.name]});
    }
  }
  push(roots);
  while(stack.length) {
    const row=stack.pop()!;
    result.push(row);
    if(row.node.children) push(row.node.children,row);
  }
  return result;
}

export function resolveTopic(rows:Branch[], key?:string, category?:string) {
  const exact=rows.find(r=>r.key===key);
  if(exact) return exact;
  const matches=rows.filter(r=>r.node.name===category);
  return matches.length===1 ? matches[0] : undefined;
}

export function moveBranch(row:Branch, parent:Branch|undefined, roots:Topic[]) {
  for(let p=parent;p;p=p.parent) if(p.node===row.node) return false;
  if(parent?.node===row.parent?.node) return false;
  const target=parent ? (parent.node.children ??= []) : roots;
  if(target.some(n=>n.name===row.node.name || n.id===row.node.id)) return false;
  row.node.key=row.key;
  row.siblings.splice(row.siblings.indexOf(row.node),1);
  target.push(row.node);
  return true;
}
