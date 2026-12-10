// 3D 시험: GLB 불러오기·애니메이션 재생 확인용 샘플을 코드로 만든다(외부 다운로드 없음, 우리가 만든 것이라 라이선스 문제 없음).
// 만들어지는 것: 탑 모양(받침·몸통·지붕) + 지붕이 도는 애니메이션 "spin" + 몸통이 위아래로 눌리는 "bob" → public/models/sample.glb
// 사용: node scripts/make-sample-glb.mjs
import { writeFileSync, mkdirSync } from 'node:fs';
import {
  AnimationClip, BoxGeometry, ConeGeometry, CylinderGeometry, Group, Mesh, MeshStandardMaterial, QuaternionKeyframeTrack, Quaternion, Vector3, VectorKeyframeTrack,
} from 'three';
import { GLTFExporter } from 'three/examples/jsm/exporters/GLTFExporter.js';

// node에는 FileReader가 없어 GLTFExporter가 쓰는 만큼만 채운다
globalThis.FileReader = class {
  readAsArrayBuffer(b) { b.arrayBuffer().then((r) => { this.result = r; this.onloadend?.(); this.onload?.({ target: this }); }); }
  readAsDataURL(b) { b.arrayBuffer().then((r) => { this.result = 'data:application/octet-stream;base64,' + Buffer.from(r).toString('base64'); this.onloadend?.(); this.onload?.({ target: this }); }); }
};

const root = new Group(); root.name = 'SampleTower';
const base = new Mesh(new BoxGeometry(0.8, 0.2, 0.8), new MeshStandardMaterial({ color: 0x8a8478 })); base.position.y = 0.1; base.name = 'base';
const body = new Mesh(new CylinderGeometry(0.25, 0.3, 0.8, 12), new MeshStandardMaterial({ color: 0x4f7fa8 })); body.position.y = 0.6; body.name = 'body';
const roof = new Mesh(new ConeGeometry(0.38, 0.4, 6), new MeshStandardMaterial({ color: 0xd8b04a, metalness: 0.3, roughness: 0.5 })); roof.position.y = 1.2; roof.name = 'roof';
root.add(base, body, roof);

const q = (a) => new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), a).toArray();
const spin = new AnimationClip('spin', 2, [new QuaternionKeyframeTrack('roof.quaternion', [0, 0.5, 1, 1.5, 2], [...q(0), ...q(Math.PI / 2), ...q(Math.PI), ...q((3 * Math.PI) / 2), ...q(2 * Math.PI)])]);
const bob = new AnimationClip('bob', 1, [new VectorKeyframeTrack('body.scale', [0, 0.5, 1], [1, 1, 1, 1, 0.85, 1, 1, 1, 1])]);

const glb = await new GLTFExporter().parseAsync(root, { binary: true, animations: [spin, bob] });
mkdirSync('public/models', { recursive: true });
writeFileSync('public/models/sample.glb', Buffer.from(glb));
console.log('public/models/sample.glb', Buffer.from(glb).length, 'bytes');
