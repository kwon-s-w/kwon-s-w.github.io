---
title: "[CKA] NetworkPolicy"
description: "NetworkPolicy 문제해설"
pubDate: "2026-12-29"
slug: "cka-networkpolicy"
topic: "cloud-native/kubernetes/cka"
category: "CKA"
tags: []
draft: false
---

# CKA 실전 4-2 | frontend와 backend 사이에 필요한 통신만 허용하는 NetworkPolicy 고르기

`frontend` 파드에서 `backend` 파드의 `8080`번 포트로 요청을 보냈지만 응답이 없다. 정책을 적용한 뒤 같은 요청을 보냈더니 응답이 왔다. 이 결과만으로 **least permissive** 조건까지 만족했다고 볼 수 있을까?

통신이 되는지는 **적용 전후의 응답**으로 확인한다. 허용 범위가 가장 좁은지는 **후보 YAML의 출발지와 도착지**를 비교해야 알 수 있다. 강의 예시에서는 두 정책 모두 요청을 통과시키지만, 그중 하나는 `webserver` 파드까지 허용한다.

**목차**

1. [문제 분석](#part-1-문제-분석)
2. [핵심 개념](#part-2-핵심-개념)
3. [명령어와 YAML 읽기](#part-3-명령어와-yaml-읽기)
4. [문제 해결 전략](#part-4-문제-해결-전략)
5. [공식 문서 탐색](#part-5-공식-문서-탐색)
6. [실전 풀이](#part-6-실전-풀이)
7. [능동적 복습](#part-7-능동적-복습)
8. [실전 훈련](#part-8-실전-훈련)
9. [최종 복습](#part-9-최종-복습)

[지문만 보고 혼자 풀기](#훈련-5-지문만-보고-풀기)

## Part 1. 문제 분석

### 문제 원문

**Quick Reference** · [NetworkPolicy](https://kubernetes.io/docs/concepts/services-networking/network-policies/) · [네트워크 정책 한국어 문서](https://kubernetes.io/ko/docs/concepts/services-networking/network-policies/) · [Service](https://kubernetes.io/docs/concepts/services-networking/service/) · [Deployment](https://kubernetes.io/docs/concepts/workloads/controllers/deployment/)

> You must connection to the correct host.  
> Failure to do so may result in a zero score.

```text
[candidate@base] $ ssh cka0001
```

**TASK**

> We have frontend and backend Deployments in separate namespaces (frontend and backend). They need to communicate.
>
> **Analyze:** Inspect the frontend and backend Deployments to understand their communication requirements.
>
> **Apply:** From the **NetworkPolicy** YAML files in the `~/netpol` folder, choose **one** to apply. It must:
>
> - Allow communication between frontend and backend.
> - Be as restrictive as possible (**least permissive**)
> - Do not delete or change the existing `deny-all` netpol's
>
> Failure to follow these rules may result in a score reduction or zero.

### 문제에서 요구하는 작업은 어디까지일까?

> #### 세 표현으로 정하는 작업 범위
>
> - **Analyze** · 두 Deployment가 만드는 파드의 라벨과 통신 방향을 파악한다.
> - **Choose one** · `~/netpol`에 있는 YAML을 비교하고 조건에 맞는 파일 하나만 적용한다.
> - **Do not delete or change** · 기존 `deny-all` 정책은 삭제하거나 수정하지 않는다.

문제지에는 후보 파일의 내용이 없다. 이 글에서는 함께 제공된 **Services & Networking 강의 자료 7쪽**의 구성을 사용한다. 이 예시에서 요청은 `frontend`에서 시작해 `backend`로 들어간다. 시험에서는 실제 Deployment와 후보 파일을 보고 판단한다.

## Part 2. 핵심 개념

### 누가 먼저 연결을 시작할까?

NetworkPolicy는 파드가 어떤 상대와 통신할 수 있는지 정하는 규칙이다. 방향은 **정책이 적용되는 파드의 입장**에서 읽는다.

```text
frontend 네임스페이스             backend 네임스페이스
┌──────────────────┐            ┌──────────────────┐
│ app: frontend    │ ── 요청 ──→ │ app: backend     │
└──────────────────┘            └──────────────────┘
     나가는 쪽                       들어오는 쪽
       Egress                          Ingress
```

| 기준이 되는 파드 | 살펴볼 방향 | 질문 |
| --- | --- | --- |
| 요청을 보내는 `frontend` | `Egress` | 이 파드가 요청을 내보낼 수 있는가? |
| 요청을 받는 `backend` | `Ingress` | 이 파드가 해당 출발지의 요청을 받을 수 있는가? |

강의 예시에서는 `frontend` 쪽에서 요청을 내보낼 수 있고, `backend`의 `deny-all`이 새 연결을 제한한다. 그래서 후보들은 `backend`에 적용할 `Ingress` 정책이다. 앞 문제에서 만들었던 웹 주소용 Ingress와 달리, 여기서 `Ingress`는 **파드로 들어오는 통신 방향**을 뜻한다.

### deny-all을 그대로 두고 어떻게 허용할까?

같은 파드의 같은 방향에 여러 NetworkPolicy가 적용되면 각 정책이 허용하는 범위를 합친다. 강의의 `deny-all`은 `backend`의 모든 파드를 선택하고, 들어오거나 나가는 새 연결을 하나도 허용하지 않는다.

> #### backend에 적용되는 정책 두 개를 함께 읽기
>
> | 정책 | 들어오는 요청 중 허용하는 범위 |
> | --- | --- |
> | `deny-all` | 없음 |
> | 필요한 통신을 허용하는 정책 | 조건에 맞는 `frontend` 파드가 보내는 요청 |
> | **두 정책을 함께 적용** | **조건에 맞는 요청만 허용** |

허용된 요청에 대한 **응답은 자동으로 허용**된다. `backend`가 먼저 `frontend`로 새 연결을 시작하는 것은 별개의 문제다. 또 `frontend`의 Egress가 차단된 환경이라면 `backend`의 Ingress만 허용해서는 연결이 성립하지 않는다. [Kubernetes의 파드 격리와 정책 결합 규칙](https://kubernetes.io/docs/concepts/services-networking/network-policies/)

### 같은 네임스페이스에서도 파드를 구분해야 하는 이유

강의 자료의 `frontend` 네임스페이스 안에는 서로 다른 라벨을 가진 파드가 있다. 라벨은 `app: frontend`처럼 대상을 구분하기 위해 붙이는 키와 값이다.

강의의 `deny-all`을 유지한 채 `netpol2`를 추가하면 두 파드의 접속 결과가 달라진다.

```mermaid
flowchart LR
    subgraph FROM["frontend 네임스페이스"]
        A["app: frontend"]:::op
        B["app: webserver"]:::base
    end
    A -->|허용| C["app: backend"]:::ok
    B -. 출발지 불일치 .-> D["차단"]:::stop
    classDef op fill:#e0edff,stroke:#3674ce,color:#103e82,stroke-width:1.5px
    classDef ok fill:#dcf8ee,stroke:#149174,color:#075b49,stroke-width:1.5px
    classDef stop fill:#ffe7e9,stroke:#d55367,color:#902137,stroke-width:1.5px
    classDef base fill:#edf2f8,stroke:#718399,color:#24374e,stroke-width:1.5px
```

네임스페이스만 검사하면 두 파드 모두 출발지가 될 수 있다. 그 안에서 `app: frontend`라는 파드 라벨까지 확인해야 `webserver`를 제외할 수 있다.

## Part 3. 명령어와 YAML 읽기

### podSelector가 두 번 나오면 어디부터 볼까?

셀렉터(selector)는 라벨을 비교해 대상을 고르는 조건이다. 아래는 강의 자료의 `netpol2`를 읽기 쉽게 정리한 YAML이다. 실전에서는 제공된 파일에서 이 구조를 찾으면 된다.

```yaml
apiVersion: networking.k8s.io/v1
kind: NetworkPolicy
metadata:
  name: netpol2
  namespace: backend
spec:
  podSelector:
    matchLabels:
      app: backend
  policyTypes:
    - Ingress
  ingress:
    - from:
        - namespaceSelector:
            matchLabels:
              name: frontend
          podSelector:
            matchLabels:
              app: frontend
```

> #### 위에서 아래로 읽는 세 위치
>
> - **metadata.namespace** · 정책을 둘 곳이다. 이 정책은 `backend` 네임스페이스에 속한다.
> - **spec.podSelector** · 정책이 적용될 파드다. 여기서는 요청을 받는 `app: backend` 파드다.
> - **ingress[].from[]** · 요청을 보내도 되는 출발지다. 네임스페이스와 그 안의 파드를 함께 고른다.

같은 `podSelector`라도 위치가 다르다. **`spec` 바로 아래는 정책 대상**, **`from` 안은 허용할 출발지**다.

### 하이픈 하나가 허용 범위를 바꾼다

**한 항목에 조건 두 개를 넣으면 두 조건을 모두 만족해야 한다.**

```yaml
from:
  - namespaceSelector:
      matchLabels:
        name: frontend
    podSelector:
      matchLabels:
        app: frontend
```

`from` 아래의 `-`가 하나다. `name: frontend` 라벨을 가진 네임스페이스 안에서 `app: frontend` 파드만 골라낸다.

**두 항목으로 나누면 둘 중 하나만 만족해도 된다.**

```yaml
from:
  - namespaceSelector:
      matchLabels:
        name: frontend
  - podSelector:
      matchLabels:
        app: frontend
```

이번에는 `podSelector` 앞에도 `-`가 있다. 첫 항목은 `name: frontend`인 네임스페이스의 모든 파드를 허용한다. 두 번째 항목은 네임스페이스 조건이 없으므로 **정책이 있는 `backend` 네임스페이스**에서 `app: frontend`인 파드를 허용한다. [공식 문서의 두 가지 셀렉터 예시](https://kubernetes.io/docs/concepts/services-networking/network-policies/#behavior-of-to-and-from-selectors)

### 파드 안에서 curl 실행하기

```text
kubectl exec -n frontend [출발지 파드 이름] -it -- curl [목적지 파드 IP]:8080
└─────────── 어느 파드에서 실행할까? ───────────┘    └── 어디로 보낼까? ──┘
```

`--`를 기준으로 왼쪽은 `kubectl`에 줄 명령이고, 오른쪽은 컨테이너 안에서 실행할 명령이다. `frontend` 파드 안에서 실행해야 그 파드가 요청의 출발지가 된다. SSH로 접속한 노드에서 `curl`만 실행하면 출발지가 달라진다.

| 구문 | 역할 |
| --- | --- |
| `kubectl get -n backend pod -o wide` | `backend` 네임스페이스의 파드 목록에 `IP` 열을 함께 표시한다. |
| `exec -n frontend` | `frontend` 네임스페이스에서 명령을 실행할 파드를 지정한다. |
| `-it` | `-i`로 표준 입력을 연결하고 `-t`로 터미널을 할당한다. 강의와 같은 형태로 쓰며, 단순한 `curl` 호출에서는 생략할 수 있다. |
| `curl 10.244.2.17:8080` | 예시 IP를 가진 backend 파드의 `8080`번 포트로 HTTP 요청을 보낸다. |
| `apply -f` | 뒤에 지정한 YAML 파일을 적용한다. |

[공식 문서의 kubectl exec 구문](https://kubernetes.io/docs/reference/kubectl/generated/kubectl_exec/)과 [kubectl get의 wide 출력 예시](https://kubernetes.io/docs/reference/kubectl/generated/kubectl_get/)에서 각 옵션을 확인할 수 있다.

## Part 4. 문제 해결 전략

### 지문의 Analyze를 읽고 확인할 값

지정된 호스트에서 두 Deployment를 조회한다. `-o yaml`로 설정을 펼치면 파드 라벨과 컨테이너 설정을 함께 볼 수 있다.

```bash
kubectl get deploy frontend -n frontend -o yaml
kubectl get deploy backend -n backend -o yaml
```

`spec.template.metadata.labels`를 찾는다. 이곳에 적힌 라벨이 Deployment가 만드는 파드에 붙는다. 맨 위의 `metadata.labels`는 Deployment 자체의 라벨이다. [Deployment의 파드 템플릿](https://kubernetes.io/docs/concepts/workloads/controllers/deployment/)

| 조회한 Deployment | 강의 예시의 파드 라벨 |
| --- | --- |
| `frontend` | `app: frontend` |
| `backend` | `app: backend` |

컨테이너의 `env`나 `args`에 상대 서비스 주소가 보이면 누가 요청을 보내는지 파악할 수 있다. 강의 예시에서는 `frontend → backend` 방향의 연결을 허용해야 한다.

다음으로 출발지 네임스페이스의 라벨을 확인하고, `ls`로 파일 이름을, `cat`으로 각 후보의 내용을 읽는다.

```bash
kubectl get ns frontend --show-labels
ls ~/netpol
cat ~/netpol/*.yaml
```

> #### 여기서 혼동하기 쉬운 두 값
>
> - **네임스페이스 이름** · `frontend`라는 이름으로 네임스페이스를 조회한다.
> - **네임스페이스 라벨** · 후보의 `matchLabels`에 `name: frontend`가 있으므로 조회 결과에서 `name=frontend`가 있는지 본다.

네임스페이스 이름이 `frontend`여도 `name=frontend` 라벨이 자동으로 붙는 것은 아니다. Kubernetes가 자동으로 붙이는 `kubernetes.io/metadata.name=frontend`는 키가 다르다. 후보에 적힌 키와 값을 그대로 비교한다. [네임스페이스의 자동 라벨](https://kubernetes.io/docs/concepts/overview/working-with-objects/namespaces/)

### 기존 deny-all은 어떻게 읽을까?

강의 자료에서 `backend`의 `deny-all`은 아래와 같이 설정되어 있다.

```yaml
spec:
  podSelector: {}
  policyTypes:
    - Ingress
    - Egress
  ingress: []
  egress: []
```

`podSelector: {}`는 해당 네임스페이스의 모든 파드를 선택한다. `ingress: []`와 `egress: []`는 이 정책 자체가 허용하는 규칙이 없다는 뜻이다. 기존 정책은 그대로 둔다.

### 통신이 되는 후보부터 남긴 뒤 허용 범위를 비교한다

세 후보 모두 `app: frontend`를 출발지에 포함한다. 먼저 목적지 파드를 확인한 뒤, 필요 없는 출발지까지 허용하는지 비교한다.

```mermaid
flowchart TD
    A{"app: backend를
포함하는가?"}:::check
    A -->|아니요| B["netpol3 제외
database 대상"]:::stop
    A -->|예| C{"webserver도
허용하는가?"}:::check
    C -->|예| D["netpol1 제외
범위가 넓음"]:::stop
    C -->|아니요| E["netpol2 선택"]:::ok
    classDef ok fill:#dcf8ee,stroke:#149174,color:#075b49,stroke-width:1.5px
    classDef stop fill:#ffe7e9,stroke:#d55367,color:#902137,stroke-width:1.5px
    classDef check fill:#fff1cc,stroke:#cc8118,color:#82410c,stroke-width:1.5px
```

도착지부터 보면 `app: database`를 고르는 후보를 바로 제외할 수 있다. 그다음 남은 두 후보에 **“`webserver`도 통과하는가?”**라는 질문을 던지면 더 좁은 정책을 찾을 수 있다.

| 강의 후보 | 요청을 받는 파드 | 요청을 보낼 수 있는 파드 | 판정 |
| --- | --- | --- | --- |
| `netpol1` | `backend`의 모든 파드 | `name: frontend`인 네임스페이스의 모든 파드 | `webserver`까지 허용 |
| **`netpol2`** | **`app: backend`** | **`name: frontend`인 네임스페이스의 `app: frontend`** | **필요한 통신을 가장 좁게 허용** |
| `netpol3` | `app: database` | `netpol2`와 동일 | 목적지 불일치 |

**`8080`은 이번 실습에서 backend 애플리케이션이 요청을 받는 포트다.** 강의의 세 후보는 모두 `ports`를 생략해 포트별 제한이 없다. 따라서 이 문제에서는 출발지와 도착지로 답이 갈린다. [NetworkPolicy API의 ports 정의](https://kubernetes.io/docs/reference/kubernetes-api/networking/network-policy-v1/)

## Part 5. 공식 문서 탐색

시험용 브라우저에서 문제의 [NetworkPolicy 공식 문서](https://kubernetes.io/docs/concepts/services-networking/network-policies/)를 열고 필요한 단어를 검색한다. Kubernetes 문서의 자체 검색을 사용할 때는 외부 검색 결과를 열지 않는다. [Linux Foundation 허용 자료](https://docs.linuxfoundation.org/tc-docs/certification/certification-resources-allowed)

| 막힌 부분 | 페이지 안에서 찾을 영어 |
| --- | --- |
| `deny-all`을 두고 추가 허용이 가능한 이유 | `additive` |
| `from` 아래 하이픈의 차이 | `Behavior of`를 찾고 `namespaceSelector`와 `podSelector`가 함께 있는 두 예시를 비교한다. |
| 모든 파드를 선택하는 정책 | `Default deny all ingress traffic`에서 `podSelector: {}`를 확인한다. |

**문서 적용 연습** · 공식 예시에는 `user: alice` 네임스페이스와 `role: client` 파드를 고르는 조건이 있다. 강의 문제의 출발지를 만들려면 어떤 두 값으로 바꾸고, `from` 아래 항목은 몇 개로 둘까?

> **정답 및 해설** · 네임스페이스 조건을 `name: frontend`로, 파드 조건을 `app: frontend`로 바꾼다. 두 조건이 동시에 맞아야 하므로 `from` 목록의 같은 항목에 둔다.

2026년 12월 29일 확인 기준으로 [CKA 시험 환경](https://docs.linuxfoundation.org/tc-docs/certification/faq-cka-ckad-cks)은 v1.37, [Kubernetes 최신 릴리스](https://kubernetes.io/releases/)는 v1.38.0이다. [CKA 커리큘럼](https://github.com/cncf/curriculum/blob/main/cka/README.md)에서는 Services & Networking 영역의 네트워크 정책 정의와 적용에 해당한다.

## Part 6. 실전 풀이

먼저 지문에서 지정한 호스트에 접속하고, Part 4의 방법으로 두 Deployment와 후보 파일을 비교한다.

```bash
ssh cka0001
```

아래 명령은 `frontend` 파드 이름이 `frontend-7b8df6b5d9-k2m4p`이고 `backend` 파드 IP가 `10.244.2.17`인 예시다. **두 값은 실제 환경에서 확인한 값으로 바꾼다.**

### 1단계. frontend에서 backend로 호출해 차단 상태 확인

```bash
kubectl get -n backend pod -o wide
```

출력의 `IP` 열에서 요청을 받을 backend 파드의 주소를 읽는다. 아래는 필요한 열만 남긴 예시다.

```text
NAME                       READY   STATUS    IP
backend-6b87d4c98f-r5t8w   1/1     Running   10.244.2.17
```

이제 `kubectl exec -n frontend frontend-`까지 입력하고 **Tab 키**로 파드 이름을 완성한다. 자동 완성이 되지 않으면 `kubectl get pod -n frontend --show-labels`에서 `app=frontend`인 파드 이름을 찾는다. 같은 네임스페이스의 `webserver` 파드를 고르지 않도록 주의한다.

```bash
kubectl exec -n frontend frontend-7b8df6b5d9-k2m4p -it -- curl 10.244.2.17:8080
```

**적용 전 예상 결과** · 강의 환경에서는 `deny-all` 때문에 backend의 응답을 받지 못한다. 요청이 계속 대기하면 `Ctrl+C`로 중단하고 다음 단계로 넘어간다. 응답 지연만으로 원인을 단정하지 말고 파드 이름과 IP가 맞는지도 확인한다.

### 2단계. netpol2.yaml 하나만 적용

강의 후보 중 `netpol2`는 `backend`의 `app: backend` 파드를 대상으로 한다. 출발지는 `name: frontend` 라벨이 있는 네임스페이스의 `app: frontend` 파드로 한정한다.

```bash
kubectl apply -f ~/netpol/netpol2.yaml
```

> #### 파일을 읽을 때와 적용할 때의 차이
>
> - **비교할 때** · `cat`으로 후보 파일을 모두 읽는다. 이름이 헷갈리면 선택한 파일만 다시 열어 `metadata.name`을 확인한다.
> - **적용할 때** · `-f` 뒤에 선택한 파일 하나만 적는다. 폴더 전체를 적용하면 `netpol1`의 넓은 허용 범위까지 더해진다.

### 3단계. backend 파드 IP를 다시 확인하고 같은 요청 보내기

```bash
kubectl get -n backend pod -o wide
```

1단계에서 선택한 파드의 IP가 그대로인지 확인한다. 파드가 교체됐다면 현재 IP로 바꿔 호출한다.

```bash
kubectl exec -n frontend frontend-7b8df6b5d9-k2m4p -it -- curl 10.244.2.17:8080
```

**적용 후 예상 결과** · frontend 파드에서 backend 애플리케이션의 응답을 받는다. 응답 본문은 애플리케이션에 따라 달라진다.

| 비교할 항목 | 정책 적용 전 | 정책 적용 후 |
| --- | --- | --- |
| 출발지 | `app: frontend` 파드 | 같은 frontend 파드 |
| 목적지 | backend 파드 IP와 `8080` | 재확인한 backend 파드 IP와 `8080` |
| 기존 정책 | `deny-all` 유지 | `deny-all` 유지 |
| 예상 결과 | 연결되지 않음 | backend 응답 수신 |

응답을 받으면 필요한 통신이 열린 것이다. `webserver`까지 허용하는 `netpol1`도 같은 호출에 성공할 수 있으므로, **최소 허용 여부는 2단계에서 선택한 정책의 조건으로 판단**한다.

## Part 7. 능동적 복습

답을 읽기 전에 각 질문에 한 문장으로 답해 보자.

**1. `frontend`가 먼저 연결하면 왜 `backend` 정책에서 `Ingress`를 볼까?**

> **정답 및 해설** · 정책 대상인 `backend` 파드 입장에서는 요청이 들어오기 때문이다. 같은 연결을 `frontend` 쪽에서 보면 `Egress`다.

**2. `podSelector: {}`인 후보는 파드를 하나도 고르지 않는다는 뜻일까?**

> **정답 및 해설** · `spec.podSelector: {}`는 해당 정책의 네임스페이스에 있는 모든 파드를 선택한다. `backend` 전체가 대상이면 `app: backend`만 고르는 정책보다 적용 범위가 넓다.

**3. `deny-all`을 남겨 두고도 필요한 요청이 통과하는 이유는 무엇일까?**

> **정답 및 해설** · 같은 파드와 방향에 적용되는 정책들의 허용 범위가 합쳐진다. `deny-all`이 허용하는 연결은 없지만 새 정책이 허용한 연결은 통과할 수 있다.

## Part 8. 실전 훈련

후보 파일을 열었을 때 무엇부터 읽을지 떠올리는 연습이다. 처음에는 한 가지 조건만 보고, 마지막에는 지문 전체를 보고 작업 순서를 정한다.

### 훈련 1. Deployment에서 올바른 라벨 고르기

아래 Deployment가 만든 파드에서 오는 요청을 허용하려고 한다. `from` 안의 `podSelector.matchLabels`에는 어떤 라벨을 넣어야 할까?

```yaml
metadata:
  name: frontend
  labels:
    team: shop
spec:
  template:
    metadata:
      labels:
        app: frontend
```

#### 정답 및 해설

`app: frontend`를 고른다. 정책이 비교하는 대상은 파드다. `team: shop`은 이 예시에서 Deployment 자체에 붙은 라벨이다.

### 훈련 2. 요청 방향을 정책 필드로 바꾸기

`frontend`의 `app: frontend` 파드가 `backend`의 `app: backend` 파드로 연결한다. 요청을 받는 쪽에 정책을 둔다면 세 빈칸에 무엇을 넣을까?

```yaml
metadata:
  namespace: ___
spec:
  podSelector:
    matchLabels:
      app: ___
  policyTypes:
    - ___
```

#### 정답 및 해설

```yaml
metadata:
  namespace: backend
spec:
  podSelector:
    matchLabels:
      app: backend
  policyTypes:
    - Ingress
```

먼저 정책을 적용할 네임스페이스를 고른다. 그 안에서 목적지 파드를 선택하고, 들어오는 요청을 다루므로 `Ingress`를 쓴다.

### 훈련 3. 하이픈 하나로 범위가 넓어진 이유 찾기

다음 후보는 `backend` 네임스페이스의 정책이다. `frontend` 네임스페이스에는 `name: frontend` 라벨이 있다. 그 안의 `app: webserver` 파드도 아래 조건을 통과할까?

```yaml
from:
  - namespaceSelector:
      matchLabels:
        name: frontend
  - podSelector:
      matchLabels:
        app: frontend
```

#### 정답 및 해설

**통과한다.** `from` 아래 항목이 두 개다. `webserver`는 첫 번째 네임스페이스 조건 하나만으로 이미 허용된다. 두 조건을 동시에 요구하는 후보의 모양은 다음과 같다.

```yaml
from:
  - namespaceSelector:
      matchLabels:
        name: frontend
    podSelector:
      matchLabels:
        app: frontend
```

### 훈련 4. 번호가 바뀐 후보에서 최소 허용 정책 고르기

`shop` 네임스페이스에는 `app: cart`와 `app: admin` 파드가 있다. 그중 `cart`만 `data` 네임스페이스의 `app: redis`에 접속해야 한다. 세 후보의 포트 조건은 같다. 어느 파일을 선택할까?

| 후보 | 출발지 | 목적지 |
| --- | --- | --- |
| A | `shop`의 `app: cart` | `data`의 `app: redis` |
| B | `shop`의 모든 파드 | `data`의 `app: redis` |
| C | `shop`의 `app: cart` | `data`의 `app: mysql` |

#### 정답 및 해설

**A**를 선택한다. C는 목적지가 달라 필요한 접속이 되지 않는다. B는 `admin`까지 허용한다. A만 올바른 목적지와 필요한 출발지를 동시에 선택한다.

### 훈련 5. 지문만 보고 풀기

> You must connection to the correct host.  
> Failure to do so may result in a zero score.

```text
[candidate@base] $ ssh cka0001
```

**TASK**

> We have frontend and backend Deployments in separate namespaces (frontend and backend). They need to communicate.
>
> **Analyze:** Inspect the frontend and backend Deployments to understand their communication requirements.
>
> **Apply:** From the **NetworkPolicy** YAML files in the `~/netpol` folder, choose **one** to apply. It must:
>
> - Allow communication between frontend and backend.
> - Be as restrictive as possible (**least permissive**)
> - Do not delete or change the existing `deny-all` netpol's
>
> Failure to follow these rules may result in a score reduction or zero.

#### 정답 및 해설

```bash
ssh cka0001
```

두 Deployment의 파드 라벨과 후보 YAML을 대조한다. 아래 예시의 파드 이름과 IP는 실제 조회한 값으로 바꾼다.

**① 적용 전 호출**

```bash
kubectl get -n backend pod -o wide
kubectl exec -n frontend frontend-7b8df6b5d9-k2m4p -it -- curl 10.244.2.17:8080
```

backend 응답을 받지 못하는지 확인한다. 요청이 계속 대기하면 `Ctrl+C`로 중단한다.

**② 선택한 정책 적용**

```bash
kubectl apply -f ~/netpol/netpol2.yaml
```

`netpol1`은 `webserver`까지 허용하고, `netpol3`는 `database`를 대상으로 한다. 강의 예시의 정답은 `frontend → backend`에 필요한 파드를 정확히 고르는 **`netpol2.yaml`**이다.

**③ 적용 후 다시 호출**

```bash
kubectl get -n backend pod -o wide
kubectl exec -n frontend frontend-7b8df6b5d9-k2m4p -it -- curl 10.244.2.17:8080
```

같은 출발지에서 backend 응답이 오는지 확인한다. 이 과정에서 기존 `deny-all`은 유지한다.

## Part 9. 최종 복습

> #### YAML을 읽을 때 던질 세 질문
>
> - **누가 받는가?** · `metadata.namespace`와 `spec.podSelector`를 본다.
> - **누가 보낼 수 있는가?** · `ingress[].from[]`의 네임스페이스와 파드 조건을 본다.
> - **누가 더 통과하는가?** · 허용할 필요가 없는 파드 하나를 골라 후보별로 비교한다.

- [ ] 두 Deployment의 파드 템플릿에서 실제 라벨을 확인했다.
- [ ] 요청이 시작되는 쪽과 받는 쪽을 구분했다.
- [ ] 네임스페이스 라벨과 파드 라벨이 같은 `from` 항목에 있는지 확인했다.
- [ ] 필요한 통신을 허용하는 후보 중 범위가 가장 좁은 파일 하나만 적용했다.
- [ ] 기존 `deny-all`을 수정하거나 삭제하지 않았다.
- [ ] 같은 frontend 파드에서 backend 파드의 `8080`번 포트로 요청해 적용 전후의 차이를 확인했다.

**한 문장 복습** · 적용 전후의 호출로 통신 성공 여부를 확인하고, 후보별로 허용되는 파드를 비교해 최소 허용 정책을 고른다.
