type Visit = {visit_time:string;duration_minutes:number};

export function conflictingVisits<T extends Visit>(days: {date:string;items:T[]}[]):Set<T> {
  const intervals = days.flatMap(day=>day.items.map(visit=>{
    const start = Date.parse(day.date+'T'+visit.visit_time+':00+07:00');
    return {visit,start,end:start+visit.duration_minutes*60_000};
  })).filter(slot=>Number.isFinite(slot.start)&&slot.end>slot.start)
    .sort((left,right)=>left.start-right.start);
  const conflicts = new Set<T>();
  let latest: typeof intervals[number] | undefined;
  for(const slot of intervals){
    if(latest && slot.start<latest.end){
      conflicts.add(latest.visit);
      conflicts.add(slot.visit);
    }
    if(!latest || slot.end>latest.end)latest=slot;
  }
  return conflicts;
}
