import {Card, IconButton, Slider} from '@millotp/bobine';
import {ChevronFirst, ChevronLast, ChevronLeft, ChevronRight, Pause, Play} from 'lucide-react';
import {useEffect, useState} from 'react';
import type {Plot} from '../../plot/gcode.ts';
import {nextStop, positionAt, previousStop} from '../../plot/playback.ts';

// Where the playback of a plot is. Without a time, the whole drawing shows; another plot starts without one.
export function usePlayback(plot: Plot | null) {
  const [state, setState] = useState<{plot: Plot; time: number; playing: boolean} | null>(null);
  const [speed, setSpeed] = useState(20);
  const now = state?.plot===plot ? state : null, playing = now?.playing ?? false;
  useEffect(()=>{
    if(!playing) return;
    let last: number | undefined, frame = requestAnimationFrame(function step(at){
      const passed = (at-(last ?? at))/1000*speed;
      last = at;
      setState(s=>{
        if(!s) return s;
        const time = Math.min(s.plot.total, s.time+passed);
        return {...s, time, playing:time<s.plot.total};
      });
      frame = requestAnimationFrame(step);
    });
    return ()=>cancelAnimationFrame(frame);
  }, [playing, speed]);
  return {
    time:now?.time ?? null, playing, speed, setSpeed,
    seek:(time: number, play = false)=>{ if(plot) setState({plot, time, playing:play}); },
    stop:()=>setState(null),
  };
}

// The numbers of an outdated plot stay while the next one is made, but it can't be played
export function Player({plot, fresh, playback}: {plot: Plot | null; fresh: boolean; playback: ReturnType<typeof usePlayback>}) {
  const {time, playing, speed, setSpeed, seek} = playback, total = plot?.total ?? 0;
  const at = time ?? total, atStart = !fresh || at<=0, atEnd = !fresh || at>=total; // the whole drawing shows: that is the end
  const now = plot && time!==null ? positionAt(plot, time) : null;
  return <Card className="shrink-0"><div className="flex flex-wrap items-center gap-x-6 gap-y-3">
    <div className="flex gap-1">
      <IconButton icon={ChevronFirst} label="Jump to the start" disabled={atStart} onClick={()=>seek(0)}/>
      <IconButton icon={ChevronLeft} label="Previous line" disabled={atStart} onClick={()=>seek(previousStop(plot!, at))}/>
      <IconButton icon={playing ? Pause : Play} label={playing ? 'Pause' : 'Play'} variant="secondary" disabled={!fresh}
        onClick={()=>seek(at>=total ? 0 : at, !playing)}/>
      <IconButton icon={ChevronRight} label="Next line" disabled={atEnd} onClick={()=>seek(nextStop(plot!, at))}/>
      <IconButton icon={ChevronLast} label="Jump to the end" disabled={atEnd} onClick={()=>seek(total)}/>
    </div>
    <div className="min-w-60 flex-[2]">
      <Slider label="Time" unit="s" min={0} max={Math.ceil(total)} value={Math.round(at)} disabled={!fresh} onChange={value=>seek(Math.min(value, total))}
        aside={now && <span className="text-xs text-muted tabular-nums">Line {now.move.line} · X {now.at.x.toFixed(1)} Y {now.at.y.toFixed(1)}</span>}/>
    </div>
    <div className="min-w-48 flex-1"><Slider label="Speed" unit="×" min={1} max={50} value={speed} onChange={setSpeed}/></div>
  </div></Card>;
}
