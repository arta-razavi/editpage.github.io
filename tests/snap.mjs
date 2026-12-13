import assert from 'node:assert/strict';
import {snapRect} from '../js/snap.js';
import {insertBetween} from '../js/insert.js';

const box={left:20,top:20,width:960,height:760};
const rect=(left,top,width=80,height=40)=>({left,top,width,height});
const place=(want,peers,extra={})=>snapRect({want,box,peers,occupied:peers,gap:12,...extra});

// Distant peers can align across empty space even with different dimensions.
const far=rect(100,100);
assert.equal(place(rect(750,105),[far]).rect.top,100);
assert.equal(place(rect(750,63,80,80),[far]).rect.top,60);
assert.equal(place(rect(750,81,80,80),[far]).rect.top,80);
assert.equal(place(rect(96,560),[far]).rect.left,100);
assert.equal(place(rect(62,560,120),[far]).rect.left,60);
assert.equal(place(rect(78,560,120),[far]).rect.left,80);

// Repeated gutters work forwards, backwards and between unequal objects.
const pair=[rect(250,200),rect(400,200,120)];
assert.equal(place(rect(595,200),pair).rect.left,590);
assert.equal(place(rect(98,200),pair).rect.left,100);
const between=place(rect(322,200,100),[rect(140,200),rect(520,200)]);
assert.equal(between.rect.left,320);
assert.equal(between.lines.filter(line=>line.spacing).length,2);
assert.equal(place(rect(100,404),[far,rect(100,250)]).rect.top,400);

// Resize towards a distant edge or match dimensions without moving the
// opposite edge. Extending a row with a resize also matches its gap.
assert.equal(place(rect(40,600,137),[far],{edge:'e'}).rect.width,140);
assert.equal(place(rect(360,405,82,43),[far],{edge:'se'}).rect.width,80);
assert.equal(place(rect(360,405,82,43),[far],{edge:'se'}).rect.height,40);
assert.equal(place(rect(594,200,106),pair,{edge:'w'}).rect.left,590);
assert.equal(place(rect(594,200,106),pair,{edge:'w'}).rect.width,110);

// Shift bypasses magnets, never the page margin or sibling clearance.
assert.deepEqual(place(rect(750,104),[far],{free:true}),{rect:rect(750,104),lines:[]});
assert.equal(place(rect(0,100),[],{free:true}).rect.left,20);
assert.equal(place(rect(180,100),[far],{free:true}).rect.left,192);
assert.equal(place(rect(20,100,100),[far],{edge:'e',free:true}).rect.width,68);
console.log('PASS: magnetic alignment, matching sizes, equal spacing, Shift and clearance');

// A centred split, equal outside margins, and a wider custom gutter.
const region={...box,outer:rect(0,0,1000,800)};
const left=rect(48,110,411),right=rect(541,110,411);
const split=place(rect(20,100,471),[],{edge:'e',box:region});
assert.equal(split.rect.width,474);
assert.ok(split.lines.some(l=>l.from===494 && l.to===506));
const mirror=place(rect(545,110,411),[left],{box:region});
assert.deepEqual(mirror.rect,right);
assert.ok(mirror.lines.some(l=>l.from===0 && l.to===48));
assert.ok(mirror.lines.some(l=>l.from===952 && l.to===1000));
assert.deepEqual(place(rect(48,110,407),[right],{edge:'e'}).rect,left);
assert.deepEqual(place(rect(546,110,406),[left],{edge:'w'}).rect,right);
assert.deepEqual(place(rect(541,110,406),[left],{edge:'e'}).rect,right);
assert.deepEqual(place(rect(51,110,408),[right],{edge:'w'}).rect,left);
assert.equal(place(rect(545,110,411),[left],{free:true}).rect.left,545);
assert.equal(place(rect(303,110,183),[],{box:rect(175,20,650,760),gap:20,edge:'e'}).rect.width,187);
console.log('PASS: edge insets, centred gaps and mirrored resize handles');

// Insertion follows the pointer, even if the selection was grabbed off-centre.
const neighbour=(id,left,top=100)=>({...rect(left,top),id});
const seam=(entries,x,extra={})=>insertBetween({entries,box,want:rect(x,115,60),x,y:115,gap:12,...extra});
const row=[neighbour('a',200),neighbour('b',292)];
const balanced=seam(row,286);
assert.deepEqual(balanced.rect,rect(256,100,60));
assert.deepEqual(balanced.entries.map(p=>p.left),[164,328]);
assert.deepEqual(row,[neighbour('a',200),neighbour('b',292)]);
assert.equal(seam(row,230),null);
assert.equal(seam(row,286,{y:300}),null);
assert.equal(seam([row[0],neighbour('b',400)],340),null);

// A margin on one side shifts the work to the other. Leave other rows alone.
const chain=[neighbour('a',20),neighbour('b',112),neighbour('c',204),neighbour('d',112,152)];
const packed=seam(chain,106);
assert.deepEqual(packed.entries.map(p=>p.left),[20,184,276,112]);
assert.deepEqual(packed.shifts.map(p=>p.from.id),['b','c']);
assert.equal(seam(chain.slice(0,2),106,{box:rect(20,20,172,600)}),null);
const tight=chain.slice(0,2).map(p=>({...p,minWidth:40}));
const reduced=seam(tight,106,{box:rect(20,20,172,600)});
assert.deepEqual(reduced.entries.map(p=>[p.left,p.width]),[[20,44],[148,44]]);
assert.equal(seam(tight,106,{box:rect(20,20,172,600),want:rect(106,100,80)}),null);
const column=[neighbour('a',20,20),neighbour('b',20,60)];
const stacked=seam(column,45,{gap:0,y:60});
assert.deepEqual(stacked.rect,rect(20,60,60));
assert.equal(stacked.entries[1].top,100);
console.log('PASS: gap insertion, chained moves, edge constraints, minimum widths and vertical stacking');
