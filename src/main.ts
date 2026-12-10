// 시작점: 플랫폼 서비스 + 코어(1팀) + 화면 연결.
// 기본은 첫 시제품(웨이브 1 승리 → 종료). VITE_MAX_WAVE=8 로 빌드하면 8웨이브(A-5 측정용 W8 빌드).
import './ui/style.css';
import { createGameFactory, defaultContent } from './core';
import { createPlatform } from './platform';
import { GameApp } from './ui/app';


const maxWave = Number(import.meta.env.VITE_MAX_WAVE ?? 1) || 1;
const factory = createGameFactory(defaultContent(), { maxWave });
const tutorialFactory = createGameFactory(defaultContent(), { maxWave, tutorial: true });

const host = document.getElementById('app');
// A5: 제목 글꼴(Jua)을 먼저 읽고 첫 화면을 그린다(늦게 뜨는 깜빡임 방지). 최대 300ms만 기다리고, 못 읽으면 시스템 글꼴로 시작
const fontReady = typeof document.fonts?.load === 'function'
  ? Promise.race([document.fonts.load("16px 'DF Jua'", '가'), new Promise((r) => setTimeout(r, 300))]).catch(() => undefined)
  : Promise.resolve();
void fontReady.then(() => { if (host) new GameApp(host, createPlatform(), factory, tutorialFactory); });
