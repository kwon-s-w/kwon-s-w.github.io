import {branches,moveBranch,type Topic,type Branch} from "../lib/topics";
import {themeFor} from "../lib/themes";

export function topicManager(roots:Topic[],inUse:(key:string)=>Promise<boolean>) {
  const byId=(id:string)=>document.getElementById(id)!;
  const levels=byId("topic-levels"), outline=byId("topic-tree"), status=byId("topic-status");
  const destination=byId("topic-target") as HTMLSelectElement;
  const radios=document.querySelectorAll<HTMLInputElement>("#manage [name=theme]");
  const collapsed=new Set<Topic>();
  let selected:Branch|undefined, changed=false;
  const mark=()=>{changed=true;status.textContent="저장 전 변경사항이 있습니다.";};
  const root=()=>roots.find(t=>t.id===selected?.path.split("/")[0]);
  function syncTheme(){
    const top=root();
    const theme=top && themeFor(top.id,top.theme);
    for(const radio of radios){
      radio.checked=radio.value===theme?.id;
      radio.disabled=!top;
    }
    byId("preview").style.setProperty("--topic",theme?.color??"");
  }
  for(const radio of radios)radio.onchange=()=>{
    const top=root();
    if(top){top.theme=radio.value;syncTheme();mark();}
  };
  function drawTree(rows:Branch[]){
    outline.replaceChildren();
    destination.replaceChildren(new Option("최상위로 이동",""));
    let hiddenBelow=Infinity;
    for(const row of rows){
      const {node,names,key,path}=row;
      if(!selected || (path!==selected.path&&!path.startsWith(selected.path+"/")))
        destination.add(new Option(names.join(" / "),key));
      if(names.length>hiddenBelow)continue;
      hiddenBelow=collapsed.has(node)?names.length:Infinity;
      const line=document.createElement("div");
      line.style.paddingInlineStart=Math.min(5,names.length-1)*12+"px";
      const make=(label:string,title:string,act:()=>void)=>{
        const b=document.createElement("button");
        b.type="button";b.textContent=label;b.title=title;b.setAttribute("aria-label",title);b.onclick=act;line.append(b);
        return b;
      };
      if(node.children?.length){
        const closed=collapsed.has(node);
        const b=make(closed?"▸":"▾",node.name+(closed?" 펼치기":" 접기"),()=>{
          if(closed)collapsed.delete(node);else collapsed.add(node);
          drawTree(rows);
        });
        b.setAttribute("aria-expanded",String(!closed));
      }
      const choose=make(node.name,names.join(" / "),()=>select(key));
      choose.className="choose";choose.setAttribute("aria-pressed",String(row===selected));
      make("＋",node.name+" 하위 분류 추가",()=>add(row));
      outline.append(line);
    }
    for(const b of document.querySelectorAll<HTMLButtonElement>("#manage [data-operation]")) b.disabled=!selected;
  }
  function select(key?:string){
    const rows=branches(roots);
    selected=key===undefined ? rows.find(r=>r.parent===rows[0])??rows[0] : rows.find(r=>r.key===key);
    const chain:Branch[]=[];
    for(let r=selected;r;r=r.parent){
      chain.unshift(r);
      if(r.parent)collapsed.delete(r.parent.node);
    }
    levels.replaceChildren();
    for(let i=0;i<=chain.length;i++){
      const items=i===0?roots:chain[i-1].node.children;
      if(!items?.length)break;
      const label=document.createElement("label");
      label.textContent=i===0?"대분류":i===1?"소분류":(i+1)+"단계 분류";
      const input=document.createElement("select");
      input.name=i===0?"group":i===1?"category":"level-"+i;
      input.required=!i;
      if(i||!selected)input.add(new Option(i?"현재 분류까지 선택":"분류 선택",""));
      for(const item of items)input.add(new Option(item.name,item.id));
      input.value=chain[i]?.node.id??"";
      input.onchange=()=>{
        const next=rows.find(r=>r.node===items.find(t=>t.id===input.value));
        select(next?.key??chain[i-1]?.key??"");
        (levels.querySelectorAll("select")[i] as HTMLSelectElement)?.focus();
      };
      label.append(input);levels.append(label);
    }
    byId("topic-path").textContent=selected?.names.join(" › ")??"분류를 선택하거나 새로 추가하세요.";
    drawTree(rows);syncTheme();
    return !!selected;
  }
  function add(parent?:Branch){
    const name=prompt(parent?parent.node.name+" 아래에 추가할 분류 이름":"새 최상위 분류 이름")?.trim();
    if(!name)return;
    const items=parent?(parent.node.children??=[]):roots;
    if(items.some(t=>t.name===name))return alert("같은 위치에 이미 있는 이름입니다.");
    const base=name.toLowerCase().replace(/[^a-z0-9]+/g,"-").replace(/^-|-$/g,"")||"topic";
    const prefix=parent?parent.key+"/":"";
    const existing=new Set(branches(roots).map(r=>r.key));
    let id=base;
    for(let n=2;existing.has(prefix+id)||items.some(t=>t.id===id);n++)id=base+"-"+n;
    items.push({id,name,children:[]});
    select(prefix+id);mark();
  }
  byId("topic-root").onclick=()=>add();
  for(const b of document.querySelectorAll<HTMLButtonElement>("#manage [data-operation]")){
    b.onclick=async()=>{
      const row=selected;
      if(!row)return;
      const {node,siblings,key}=row;
      const index=siblings.indexOf(node);
      let next=key;
      switch(b.dataset.operation){
        case "rename":{
          const name=prompt("새 분류 이름",node.name)?.trim();
          if(!name||name===node.name)return;
          if(siblings.some(t=>t.name===name))return alert("같은 위치에 이미 있는 이름입니다.");
          node.name=name;break;
        }
        case "remove":{
          if(node.children?.length)return alert("하위 분류부터 이동하거나 삭제하세요.");
          if(!confirm(node.name+" 분류를 삭제할까요?"))return;
          byId("studio").inert=byId("posts").inert=true;
          try{
            if(await inUse(key))return alert("이 분류에 글이 있어 삭제할 수 없습니다.");
          }catch{ return alert("글을 확인할 수 없어 삭제를 중단했습니다."); }
          finally{byId("studio").inert=byId("posts").inert=false;}
          siblings.splice(index,1);next=row.parent?.key??roots[0]?.key??roots[0]?.id??"";break;
        }
        case "move":{
          const parent=branches(roots).find(r=>r.key===destination.value);
          if(!moveBranch(row,parent,roots))return alert("같은 위치이거나 이름 또는 식별자가 겹칩니다.");
          break;
        }
        default:{
          const pos=index+(b.dataset.operation==="up"?-1:1);
          if(pos<0||pos>=siblings.length)return;
          siblings.splice(index,1);siblings.splice(pos,0,node);
        }
      }
      select(next);mark();
    };
  }
  return {select,get current(){return selected;},get dirty(){return changed;},saved(){changed=false;status.textContent="";}};
}
