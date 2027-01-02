"use client";
import {DropdownMenu} from "radix-ui";
import {useState,type MouseEvent} from "react";

type Choice={label:string;run:()=>void;disabled?:boolean};

// One portal per editor, including when the sheet has thousands of cells.
export function useSlotMenu(){
 const [menu,setMenu]=useState<{x:number;y:number;anchor:HTMLElement;choices:Choice[]}>();
 function show(e:MouseEvent<HTMLElement>,choices:Choice[]){
  e.preventDefault();
  const anchor=e.currentTarget,rect=anchor.getBoundingClientRect();
  setMenu({x:e.clientX||rect.left,y:e.clientY||rect.bottom,anchor,choices});
 }
 const popup=menu&&<DropdownMenu.Root open modal={false} onOpenChange={v=>{if(!v)setMenu(undefined);}}>
  <DropdownMenu.Trigger asChild><span style={{position:"fixed",left:menu.x,top:menu.y}}/></DropdownMenu.Trigger>
  <DropdownMenu.Portal>
   <DropdownMenu.Content className="lab-slot-menu" align="start" collisionPadding={8}
    onCloseAutoFocus={e=>{e.preventDefault();if(document.activeElement===document.body)menu.anchor.focus({preventScroll:true});}}>
    {menu.choices.map(c=><DropdownMenu.Item key={c.label} disabled={c.disabled} onSelect={c.run}>{c.label}</DropdownMenu.Item>)}
   </DropdownMenu.Content>
  </DropdownMenu.Portal>
 </DropdownMenu.Root>;
 return {show,popup};
}
