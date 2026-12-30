import {AppShell, Empty, IconButton, LinkButton, ShortcutHelp, showShortcuts, ThemeButton} from '@millotp/bobine';
import {Keyboard, PenLine, PenTool, Signature} from 'lucide-react';
import {useEffect, useSyncExternalStore} from 'react';
import {DrawingPage} from '../pages/drawing/drawing-page.tsx';
import {HandwritingPage} from '../pages/handwriting/handwriting-page.tsx';
import {PensPage} from '../pages/pens/pens-page.tsx';

const PAGES = [
  {href:'#/', label:'Drawing', icon:PenTool, page:DrawingPage, fill:true},
  {href:'#/handwriting', label:'Handwriting', icon:Signature, page:HandwritingPage, fill:false},
  {href:'#/pens', label:'Pens', icon:PenLine, page:PensPage, fill:false},
];
const onHash = (listener: () => void)=>{
  addEventListener('hashchange', listener);
  return ()=>removeEventListener('hashchange', listener);
};

export function App() {
  const href = useSyncExternalStore(onHash, ()=>location.hash || '#/');
  const current = PAGES.find(page=>page.href===href);
  useEffect(()=>{
    document.title = current ? `${current.label} – BambuPlot` : 'BambuPlot';
    scrollTo(0, 0);
  }, [current]);
  return <>
    <AppShell sections={[{pages:PAGES}]} current={href} fill={current?.fill}
      brand={<span className="flex items-center gap-2.5 text-base font-bold"><PenTool aria-hidden className="size-6 text-accent-ink"/>BambuPlot</span>}
      tools={<>
        <ThemeButton/>
        <IconButton icon={Keyboard} label="Shortcuts" shortcut="?" onClick={()=>showShortcuts()} className="pointer-coarse:hidden"/>
      </>}>
      {current ? <current.page/> : <Empty title="This page does not exist" action={<LinkButton href="#/">Go to the drawing</LinkButton>}/>}
    </AppShell>
    <ShortcutHelp/>
  </>;
}
