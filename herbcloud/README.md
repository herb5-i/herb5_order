# HerbCloud

가게 컴퓨터를 **우리만 쓰는 파일 저장소(NAS)** 로 만드는 Windows 프로그램이에요.
구글 드라이브처럼 쓰지만 파일은 가게 HDD에만 있어요.

- 휴대폰 · PC 어디서나 파일 올리기 · 받기 · 보기 · 찾기 · 공유
- 사용자마다 권한, 휴지통, 백업 · 되살리기
- 나중에 **미니 PC로 그대로 옮기기** (HDD를 옮겨 꽂거나 꾸러미로 복사)
- 원래 있던 파일은 지우거나 포맷하지 않아요

| 무엇을 하고 싶나요? | 문서 |
|---|---|
| 처음 설치하기 | [docs/INSTALL.md](docs/INSTALL.md) |
| 쓰는 방법 | [docs/USER_GUIDE.md](docs/USER_GUIDE.md) |
| 휴대폰에서 쓰기 | [docs/MOBILE_GUIDE.md](docs/MOBILE_GUIDE.md) |
| 새 컴퓨터로 옮기기 | [docs/MIGRATION.md](docs/MIGRATION.md) |
| 가게에서 확인할 것 | [docs/FIELD_CHECKLIST.md](docs/FIELD_CHECKLIST.md) |
| 안전하게 쓰기 | [docs/SECURITY.md](docs/SECURITY.md) |

개발하는 사람은 [CLAUDE.md](CLAUDE.md) → [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) → [docs/API.md](docs/API.md) 순서로 보면 돼요.
무엇을 시험했고 무엇을 아직 못 했는지는 [docs/TEST_REPORT.md](docs/TEST_REPORT.md)에 그대로 적어 뒀어요.

## 기존 Herb5 사이트와의 관계

이 폴더(`herbcloud/`)만 써요. 주문관리 사이트 · ERP · Cloudflare · Firebase · GitHub Pages는 **하나도 바꾸지 않았어요.**
개발은 따로 만든 브랜치에서 하고, Windows 시험도 `main`에서는 돌지 않아요.

> 이 저장소는 공개되어 있어서 HerbCloud **코드**도 누구나 볼 수 있어요. 파일 · 비밀번호 · 연결 열쇠는 저장소에 들어가지 않아요 (`.gitignore`로 막아 뒀어요).
