/** Coordinates refer to editable values, not the physical HTML table cells.
 * Rowspans, totals, labels and unavailable cells are never focus targets. */
export type GridAddress={section:number;row:number;column:number};
export type GridDirection="up"|"down"|"left"|"right";

export function nextGridCell<T extends GridAddress>(current:GridAddress,cells:readonly T[],direction:GridDirection):T|undefined {
  const horizontal=direction==="left"||direction==="right";
  const sign=direction==="left"||direction==="up"?-1:1;
  if(horizontal){
    return cells.filter(cell=>cell.section===current.section&&cell.row===current.row&&(cell.column-current.column)*sign>0)
      .sort((a,b)=>(a.column-b.column)*sign)[0];
  }
  // Prefer the nearest row in the same section; at the boundary, continue
  // into the next visible worksheet section at the same logical column.
  return cells.filter(cell=>cell.column===current.column&&
    (cell.section===current.section?(cell.row-current.row)*sign>0:(cell.section-current.section)*sign>0))
    .sort((a,b)=>((a.section-b.section)||(a.row-b.row))*sign)[0];
}

function address(key:string|undefined,section:number):GridAddress|null {
  const match=/^(\d+)-(\d+)$/.exec(key??"");
  return match?{section,row:Number(match[1]),column:Number(match[2])}:null;
}

/** Resolve the live DOM on every movement so grade filters and newly inserted
 * free-semester columns are reflected immediately. */
export function moveCurriculumGridFocus(input:HTMLInputElement,direction:GridDirection):boolean {
  const table=input.closest("table");
  const editor=input.closest(".cv2");
  if(!table||!editor)return false;
  const tables=Array.from(editor.querySelectorAll<HTMLTableElement>(".cv2-table-scroll > table.cv2-table"))
    .filter(candidate=>candidate.getClientRects().length>0);
  const section=tables.indexOf(table as HTMLTableElement);
  if(section<0)return false;
  const current=address(input.dataset.designCell,section);
  if(!current)return false;
  const candidates=tables.flatMap((grid,index)=>
    Array.from(grid.querySelectorAll<HTMLInputElement>("input[data-design-cell]:not(:disabled):not([readonly])"))
      .flatMap(element=>{
        const position=address(element.dataset.designCell,index);
        return position&&element.getClientRects().length>0?[{...position,element}]:[];
      }));
  const target=nextGridCell(current,candidates,direction)?.element;
  if(!target)return false;
  target.focus({preventScroll:true});
  target.scrollIntoView({block:"nearest",inline:"nearest",behavior:"instant"});
  target.select();
  return true;
}
