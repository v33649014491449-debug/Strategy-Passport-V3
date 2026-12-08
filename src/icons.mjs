const paths={
 wallet:'M3 7h17v13H3z M3 7l13-4 2 4 M20 12h-5v4h5',
 down:'m6 9 6 6 6-6',book:'M3 5c3-1 6-1 9 1 3-2 6-2 9-1v14c-3-1-6-1-9 1-3-2-6-2-9-1z M12 6v14',
 lock:'M6 10h12v11H6z M8 10V7a4 4 0 0 1 8 0v3 M12 14v3',sliders:'M4 6h8m4 0h4 M4 12h2m4 0h10 M4 18h10m4 0h2 M12 4v4 M6 10v4 M14 16v4',
 trend:'m2 17 6-6 4 3 9-10 M15 4h6v6',reverse:'M3 6l7 9 5-6 6 6 M16 15h5v-5',flat:'M3 9h18 M3 15h18',
 chart:'M3 3v18h18 M6 15l4-5 4 2 6-7',receipt:'M5 3h14v18l-3-2-4 2-4-2-3 2z M8 8h8 M8 12h6',
 terminal:'M3 4h18v16H3z M7 9l3 3-3 3 M12 15h5',layers:'M2 8l10-5 10 5-10 5z M3 12l9 5 9-5 M3 16l9 5 9-5',
 shield:'M12 2l8 4v6c0 4-3 7-8 10-5-3-8-6-8-10V6z M8 12l3 3 5-6',user:'M8 8a4 4 0 1 0 8 0 4 4 0 1 0-8 0 M4 21a8 8 0 0 1 16 0'};
export const icon=name=>'<svg aria-hidden="true" viewBox="0 0 24 24"><path d="'+paths[name]+'"/></svg>';
export function mountIcons(root=document){root.querySelectorAll('[data-icon]').forEach(el=>{el.innerHTML=icon(el.dataset.icon)})}

