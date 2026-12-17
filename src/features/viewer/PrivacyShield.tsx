import { useRef, useState, type ReactNode } from 'react';
import './shield.css';

export function PrivacyShield({ children }: { children: ReactNode }) {
  const [area, setArea] = useState(25);
  const [position, setPosition] = useState(50);
  const [zoom, setZoom] = useState(100);
  const stage = useRef<HTMLDivElement>(null);
  const top = (100 - area) * position / 100;
  const offset = useRef(0);
  return <div className="privacy-tool">
    <div className="ct-actions">
      <strong>Privacy shield · {area}% visible</strong>
      <label>Visible area<select value={area} onChange={e => setArea(Number(e.target.value))}>
        {[25,35,50].map(n => <option value={n} key={n}>{n}%</option>)}
      </select></label>
      <label>Page zoom<select value={zoom} onChange={e => setZoom(Number(e.target.value))}>
        {[50,75,100,125,150,175,200].map(n => <option value={n} key={n}>{n}%</option>)}
      </select></label>
      <label>Reading region position<input type="range" min="0" max="100" value={position}
        onChange={e => setPosition(Number(e.target.value))} /></label>
    </div>
    <p>Drag the gold handle or use the slider arrow keys. Scroll inside the strip. This visual aid cannot prevent screenshots or photography.</p>
    <div className="privacy-stage" ref={stage}>
      <div className="privacy-scroll" tabIndex={0} role="region" aria-label="Scrollable page"
        style={{clipPath:'inset('+top+'% 0 '+(100-area-top)+'% 0)'}}>
        <div className="privacy-paper" style={{width:zoom+'%'}}>{children}</div>
      </div>
      <div className="aperture" style={{top:top+'%',height:area+'%'}}>
        <span aria-hidden="true" className="shield-grip"
          onPointerDown={e=>{
            e.currentTarget.setPointerCapture(e.pointerId);
            offset.current=e.clientY-e.currentTarget.parentElement!.getBoundingClientRect().top;
          }}
          onPointerMove={e=>{
            if (!stage.current || !e.currentTarget.hasPointerCapture(e.pointerId)) return;
            const box=stage.current.getBoundingClientRect();
            const ratio=(e.clientY-box.top-offset.current)/(box.height*(1-area/100));
            setPosition(Math.round(Math.max(0,Math.min(1,ratio))*100));
          }}>Drag to read</span>
      </div>
    </div>
  </div>;
}
