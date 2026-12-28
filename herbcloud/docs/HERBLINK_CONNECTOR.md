# 외부 접속 모듈 만들기 (HerbLink를 위한 자리)

지금은 Tailscale 모듈 하나만 있어요. **HerbLink는 아직 만들지 않았어요.** 나중에 WireGuard로 직접 만들 때 NAS를 다시 만들지 않아도 되게 자리만 마련해 뒀어요.

## 약속 (버전 1)

모듈이 하는 일은 하나예요: **이 컴퓨터의 `http://127.0.0.1:포트`를 우리끼리만 쓰는 HTTPS 주소로 이어 주기.**
모듈은 사용자 · 비밀번호 · 권한 · 파일 · DB를 몰라요. 서버도 모듈이 무엇인지 몰라요.

`src/HerbCloud.Remote/Contract.cs`의 `IRemoteConnector`:

| 함수 | 뜻 |
|---|---|
| `Read()` | 지금 상태 (10초 안에 답하기) |
| `Enable(port)` | 켜기. 다른 모듈의 연결은 건드리지 않기 |
| `Disable(port)` | 이 모듈이 만든 연결만 끄기 |
| `KeepAlive()` | Windows에 로그인하지 않아도 이어지게 하기 |

`{설치 폴더}\connectors\<id>\`에 DLL과 `connector.json`을 넣으면 나타나요. HerbCloud를 다시 설치할 필요가 없어요.

```json
{
  "id": "herblink", "name": "HerbLink", "version": "0.1.0", "contract": 1,
  "assembly": "HerbCloud.Connector.HerbLink.dll",
  "type": "HerbCloud.Connector.HerbLink.HerbLinkConnector",
  "hostSuffixes": [".우리가-정한-주소"], "publicHeaders": [],
  "privateCidrs": ["10.80.0.0/16"], "adapterNames": ["herblink"], "preview": true
}
```

- `hostSuffixes`: 이 이름으로 온 요청만 서버가 받아요.
- `privateCidrs`: SMB 방화벽에 더할 사설 주소. 사설 대역이 아니면 도우미가 거절해요.
- `preview`: 화면에 '시험 중'으로 보여요.

## 꼭 지킬 것

1. 서버로 넘길 때 `X-Forwarded-For`(진짜 기기 주소)와 `X-Forwarded-Proto: https`를 붙여요. 안 붙이면 서버가 '이 컴퓨터 앞에서 연 것'으로 잘못 알 수 있어요. **보안에서 가장 중요해요.**
2. 바깥에서 온 `X-Forwarded-*`는 지우고 새로 써요.
3. 공유기 포트 열기 · 공용 인터넷 공개를 하지 않아요.
4. 관리자 권한이 필요하면 HerbCloud 도우미에 새 일(`AdminStep`)을 더하고 `Validate` · `Describe`도 써요.
5. 열쇠는 `C:\ProgramData\HerbCloud` 아래 관리자 · 서비스만 읽는 파일에 두고, 저장소(`HerbCloud_Data`)나 Git에 넣지 않아요. 새 컴퓨터에서는 새로 만들어요.

## 갈아타기 (이미 만들어 둔 절차)

`RemoteHub`가 맡아요. 화면 · API는 `/admin/remote-switch` · `remote-commit` · `remote-rollback`.

1. 새 모듈을 **후보**로 켜요. Tailscale은 그대로 켜져 있어요.
2. 휴대폰으로 새 주소에 들어와 **실제로 로그인**해요.
3. 상태가 연결됨 + 실제 로그인이 확인돼야 [바꾸기]가 돼요.
4. 바꾼 뒤에도 예전 연결은 저절로 끄지 않아요. [되돌리기]로 돌아갈 수 있어요.
5. 가게 안 접속은 어떤 모듈이든 상관없이 그대로예요. 파일 · 사용자 · 권한 · 설정도 그대로예요.

자동 시험 `SafetyTests`에 가짜 두 번째 모듈로 이 절차를 확인하는 시험이 있어요.

## HerbLink를 만들 때 정할 것 (아직 모르는 것)

- 가게 공유기 뒤에 있는 컴퓨터를 찾는 방법: 중계 서버가 필요할 수 있어요 (비용 · 운영 담당)
- 휴대폰 앱: 기존 WireGuard 앱을 쓸지, 따로 만들지
- 기기 등록 · 분실 기기 끊기 · 열쇠 바꾸기
- HTTPS 인증서를 어떻게 받을지 (앱처럼 설치하려면 필요해요)
