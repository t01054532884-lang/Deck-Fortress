// 시작점: 플랫폼 서비스 + 코어(현재 mock) + 화면 연결.
// 1팀 코어가 오면 mockFactory 대신 src/core의 GameFactory로 바꾼다.
import './ui/style.css';
import { createPlatform } from './platform';
import { GameApp } from './ui/app';
import { mockFactory } from './ui/mock/mockGame';

const host = document.getElementById('app');
if (host) new GameApp(host, createPlatform(), mockFactory);
