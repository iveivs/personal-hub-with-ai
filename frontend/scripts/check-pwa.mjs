import {readBuildInfo} from './read-build-info.mjs';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
const dist=new URL('../dist/',import.meta.url);
const read=name=>readFile(new URL(name,dist));
const html=(await read('index.html')).toString();
const build=await readBuildInfo(html);
const script=html.match(/<script[^>]*type="module"[^>]*src="([^"]+\.js)"/)?.[1];
assert.ok(script,'Missing application bundle');
assert.ok((await read(script)).toString().includes(build.label),'Application bundle must embed its exact build label');
console.log(build.label+' (UTC: '+build.timestamp+')');
const expected=process.argv.includes('--server')?'server':'preview';
assert.match(html,new RegExp('<meta[^>]*name="personalhub-mode"[^>]*content="'+expected+'"'));
assert.match(html,/viewport-fit=cover/);
assert.match(html,/href="\.\/manifest\.webmanifest"/);
assert.match(html,/href="\.\/icons\/apple-touch-icon\.png"/);
const manifest=JSON.parse(await read('manifest.webmanifest'));
assert.equal(manifest.display,'standalone');assert.equal(manifest.scope,'./');assert.equal(manifest.start_url,'./');assert.equal(manifest.id,'./');
for(const [file,size] of [['icons/apple-touch-icon.png',180],...manifest.icons.map(icon=>[icon.src,Number(icon.sizes.split('x')[0])])]){
 const png=await read(file);assert.deepEqual([...png.subarray(0,8)],[137,80,78,71,13,10,26,10]);assert.equal(png.readUInt32BE(16),size);assert.equal(png.readUInt32BE(20),size);
}
assert.deepEqual(manifest.icons.map(i=>i.sizes),['192x192','512x512']);
console.log('PWA manifest, relative paths, build mode and three PNG sizes verified.');
