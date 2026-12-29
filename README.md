# 릴피 · MR-1

마크버스 슈퍼앱의 코어 엔진 **MR-1**과, 엔진을 대화로 체험하는 시연 **릴피**의 개발 코드입니다.

**[릴피 체험하기](https://yym616.github.io/rilpy/)** · **[MR-1 시뮬레이터](https://yym616.github.io/rilpy/mr1/MR1_simulation.html)** · **[알고리즘과 계산식](mr1/ALGORITHM.md)**

## 어떻게 답하나

```text
사용자 질문
   ├─ 안전 확인이 필요한 표현 → 운동 보류와 안내
   ├─ 컨디션·수면·심박·HRV    → MR-1 엔진 결과
   ├─ 스트레칭·페이스 계산    → 기기 안의 규칙
   └─ 습관·일상 대화          → 필요할 때만 Gemini
```

규칙으로 풀 수 있는 질문에는 LLM을 쓰지 않아 토큰을 아낍니다.

## 무엇이 어디에 있나

| 파일 | 내용 |
|---|---|
| [mr1/ALGORITHM.md](mr1/ALGORITHM.md) | 점수 산식, 기준선, 상태 분류, 추천 순위와 각 계산의 이유 |
| [mr1/mr1.cjs](mr1/mr1.cjs) | 엔진 코드. 수면·안정 심박·HRV를 개인 기준과 비교해 점수와 행동을 정함 |
| [mr1/MR1_simulation.html](mr1/MR1_simulation.html) | 가상 사용자와 기기로 엔진을 시험하는 화면 |
| [mr1/geunbody.js](mr1/geunbody.js) | 근바디 목 코칭 규칙 |
| [mr1/verify_mr1.cjs](mr1/verify_mr1.cjs) 외 | 회귀·경계·기기 간 비교 시험 |
| [mr1/gemini-server/Code.gs](mr1/gemini-server/Code.gs) | Gemini 호출 서버 |
| [index.html](index.html) · [rules.json](rules.json) | 릴피 화면 · Gemini 말투와 질문 범위 |
| [engine.json](engine.json) | 가상 기록 4일에 엔진을 실행한 결과 |

## 지금 상태

| 기능 | 상태 |
|---|---|
| 웨어러블 분석과 컨디션 코칭 | 구현, 가상 기록으로 시험 중 |
| 목·어깨·손목·발목 음성 코칭 | 구현 |
| 몸 지도에서 부위 고르기 | 초기 버전. 허리·등·골반·무릎은 선택만 되고 동작은 준비 중 |
| 실제 기기 연결 | 예정 |
| 러닝 훈련 설계, 자세·영양 분석 | 예정 |

내부 시험 단계이며 진단이나 치료 목적이 아닙니다. `mr1` 폴더는 개발 원본에서 자동으로 만들어지므로 여기서 직접 고치지 않습니다.

별도의 사용 허락(라이선스)을 부여하지 않았습니다. 허락 없이 복제하거나 사용할 수 없습니다.
