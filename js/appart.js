/* The pictures on PMC TV's own apps. Flat blocks with a hard shadow, the way weather apps draw their sun and cloud, but square.
   Each is a 64 by 64 drawing; the white shapes are drawn once and used twice, once as the shadow. */
(() => {
  'use strict';
  const wrap = (id, white, over) => '<svg viewBox="0 0 64 64" xmlns="http://www.w3.org/2000/svg" aria-hidden="true"><defs><g id="w-' + id + '">' + white + '</g></defs>' +
    '<use href="#w-' + id + '" x="3" y="3" fill="rgba(0,0,0,.38)"/><use href="#w-' + id + '" fill="#FAFAF7"/>' + over + '</svg>';

  PMC.appArt = {
    livetv: wrap('tv', '<rect x="7" y="16" width="50" height="35"/><path d="M19 4h4l11 12h-4zM45 4h-4L30 16h4z"/><rect x="19" y="51" width="26" height="4"/>',
      '<rect x="12" y="21" width="40" height="25" fill="#171717"/><path d="M26 26v15l13-7.5z" fill="#7FC79C"/><rect x="45" y="24" width="4" height="4" fill="#E0614B"/>'),
    browser: wrap('web', '<rect x="6" y="9" width="52" height="46"/>',
      '<rect x="6" y="9" width="52" height="10" fill="#171717"/><rect x="10" y="12" width="4" height="4"/><rect x="16" y="12" width="4" height="4"/><rect x="22" y="12" width="4" height="4"/>' +
      '<rect x="10" y="23" width="44" height="28" fill="#2A5AA0"/><circle cx="32" cy="37" r="11" fill="#FAFAF7"/><ellipse cx="32" cy="37" rx="5" ry="11" fill="none" stroke="#2A5AA0" stroke-width="2"/><path d="M21 37h22M23 31h18M23 43h18" stroke="#2A5AA0" stroke-width="2" fill="none"/>'),
    photos: wrap('pic', '<rect x="6" y="10" width="52" height="44"/>',
      '<rect x="10" y="14" width="44" height="36" fill="#6FA8CF"/><circle cx="22" cy="24" r="5" fill="#F2D27A"/><path d="M10 50 24 31 34 43 42 35 54 50z" fill="#337957"/><path d="M10 50 20 41 30 50z" fill="#1A4934"/>'),
    weather: wrap('wx', '<path d="M14 52V44h6v-6h10v-6h14v6h8v6h6v8z"/>',
      '<circle cx="24" cy="25" r="11" fill="#F2C94C"/><rect x="22" y="5" width="4" height="6" fill="#F2C94C"/><rect x="3" y="23" width="6" height="4" fill="#F2C94C"/><rect x="9" y="9" width="4" height="4" transform="rotate(45 11 11)" fill="#F2C94C"/><rect x="35" y="9" width="4" height="4" transform="rotate(45 37 11)" fill="#F2C94C"/>' +
      '<path d="M14 52V44h6v-6h10v-6h14v6h8v6h6v8z" fill="#FAFAF7"/><rect x="14" y="48" width="44" height="4" fill="#C3CFD6"/>'),
    radio: wrap('rad', '<rect x="6" y="22" width="52" height="32"/><path d="M42 22 51 5h5l-9 17z"/>',
      '<circle cx="22" cy="38" r="10" fill="#171717"/><path d="M15 34h14M14 38h16M15 42h14" stroke="#FAFAF7" stroke-width="2" fill="none"/><rect x="38" y="28" width="14" height="6" fill="#171717"/><rect x="44" y="28" width="2" height="6" fill="#F2C94C"/><rect x="38" y="40" width="5" height="5" fill="#B4503F"/><rect x="47" y="40" width="5" height="5" fill="#171717"/>'),
    clock: wrap('clk', '<circle cx="32" cy="35" r="22"/>',
      '<path d="M6 18 15 6l6 5-9 12zM58 18 49 6l-6 5 9 12z" fill="#F2C94C"/><circle cx="32" cy="35" r="22" fill="#FAFAF7"/><rect x="30" y="21" width="4" height="15" fill="#171717"/><rect x="30" y="32" width="14" height="4" fill="#171717"/><rect x="29" y="32" width="6" height="6" fill="#B4503F"/>' +
      '<rect x="30" y="15" width="4" height="4" fill="#B49A57"/><rect x="50" y="33" width="4" height="4" fill="#B49A57"/><rect x="30" y="51" width="4" height="4" fill="#B49A57"/><rect x="10" y="33" width="4" height="4" fill="#B49A57"/>'),
  };
})();
