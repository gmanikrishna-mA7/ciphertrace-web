const palette = ['#d9bc83','#9ad6be','#adb9dc','#ec9d98','#d19fc8','#88cad0','#e7a979'];

export function Distribution({title, rows}: {title:string; rows:[string,number][]}) {
  const total = rows.reduce((sum,[,n]) => sum+n,0);
  let offset = 0;
  const gradient = rows.map(([,n],i) => {
    const start = offset;
    offset += n / total * 100;
    return palette[i%palette.length]+' '+start+'% '+offset+'%';
  });
  return <section><h2>{title}</h2>{total ? <div className="distribution">
    <div aria-hidden="true" className="ring" style={{background:'conic-gradient('+gradient.join(',')+')'}}><strong>{total}</strong></div>
    <table aria-label={title}><tbody>{rows.map(([label,n],i) => <tr key={label}>
      <th scope="row"><span style={{background:palette[i%palette.length]}} />{label}</th><td>{n}</td>
    </tr>)}</tbody></table></div> : <p>No records in this scope.</p>}</section>;
}
