---
title: "[CKA] Service"
description: "Service 문제해설"
pubDate: "2026-12-29"
slug: "cka-service"
topic: "cloud-native/kubernetes"
category: "Kubernetes"
tags: []
draft: false
---

# CKA 실전 4-2 | 기존 Deployment에 포트를 추가하고 NodePort Service로 노출하기

nginx의 80번 포트를 노출하라는 문제를 풀었다. 그런데 Service를 조회하니 `80:30130/TCP`가 보인다. 강의 실습에서 `curl localhost:` 뒤에 넣을 숫자는 어느 쪽일까?

**노드로 접속할 때는 콜론 뒤에 있는 `30130`을 쓴다.** 앞의 `80`은 Service 포트다. 이 문제에서는 어디에 접속하는지에 따라 사용할 포트가 달라진다.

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

**Quick Reference** · [Deployment](https://kubernetes.io/docs/concepts/workloads/controllers/deployment/) · [Service](https://kubernetes.io/docs/concepts/services-networking/service/)

> You must connection to the correct host.  
> Failure to do so may result in a zero score.

```text
[candidate@base] $ ssh cka0001
```

**TASK**

> Reconfigure the existing **Deployment front-end** in namespace **sp-culator** to expose **port 80/tcp** of the existing container nginx.
>
> Create a new **Service** named **front-end-svc** exposing the container **port 80/tcp**.
>
> Configure the new **Service** to also expose the individual pods via & **NodePort**

### 기존 리소스와 새 리소스 구분하기

> #### 지문의 세 동사가 알려 주는 작업
>
> - **Reconfigure** · `sp-culator`의 기존 Deployment `front-end`를 열고 `nginx` 컨테이너에 `containerPort: 80`을 추가한다.
> - **Create** · 같은 네임스페이스에 `front-end-svc`라는 Service를 만든다.
> - **Configure** · 새 Service의 `type`을 `NodePort`로 지정한다. 두 번째와 세 번째 요구사항은 Service YAML 한 개로 해결한다.

| 지문에서 찾을 표현 | 어디에 사용할까? |
| --- | --- |
| `existing Deployment front-end` | `k edit deploy`로 열 대상 |
| `existing container nginx` | Deployment의 `containers` 목록에서 수정할 항목 |
| `80/tcp` | 컨테이너와 Service에 설정할 포트 번호와 프로토콜 |
| `individual pods via & NodePort` | 노드 포트를 통해 Service가 선택한 파드에 접근하도록 설정 |

지문에 **파드 라벨**과 **특정 NodePort 번호**는 주어지지 않았다. 라벨은 기존 Deployment에서 읽는다. 포트 번호는 Kubernetes가 할당한 뒤 조회한다.

## Part 2. 핵심 개념

### Service는 어떤 파드에 요청을 보낼까?

Deployment가 만드는 파드에는 각각 IP가 있다. 파드가 교체되면 IP도 달라질 수 있다. Service는 클라이언트가 같은 이름과 포트로 계속 접속할 수 있도록, 조건에 맞는 파드를 찾아 요청을 전달한다.

그 조건을 **셀렉터(selector)**라고 한다. 강의 환경의 Service는 `sp-culator` 네임스페이스에서 `app: front-end` 라벨이 붙은 파드를 선택한다.

아래는 같은 네임스페이스에 `app: front-end`와 `app: admin` 라벨을 가진 파드가 하나씩 있는 예시다.

```mermaid
flowchart LR
    S["Service 선택 조건
app: front-end"]:::cfg -->|일치| P["파드 A · 대상
app: front-end"]:::ok
    S -. 불일치 .-> Q["파드 B · 제외
app: admin"]:::stop
    classDef cfg fill:#eee9ff,stroke:#8761d6,color:#4a2686,stroke-width:1.5px
    classDef ok fill:#dcf8ee,stroke:#149174,color:#075b49,stroke-width:1.5px
    classDef stop fill:#ffe7e9,stroke:#d55367,color:#902137,stroke-width:1.5px
```

Deployment의 `spec.template.metadata.labels`와 Service의 `spec.selector`에서 같은 키와 값을 찾는다.

> #### front-end가 두 군데에 나오는 이유
>
> - **Deployment 이름 `front-end`** · 수정할 리소스를 찾을 때 사용한다.
> - **파드 라벨 `app: front-end`** · Service가 요청을 보낼 파드를 고를 때 사용한다.

두 값이 같아 보이지만 역할은 다르다. Deployment 이름이 `front-end`여도 파드 라벨이 `app: web`이면 Service의 `selector`에는 `app: web`을 넣는다.

### 80은 세 번 적는데 30130은 어디서 나올까?

강의 자료 4쪽처럼 노드 포트가 `30130`으로 할당된 경우를 보자. 아래 두 접속 방법은 같은 Service가 선택한 파드로 이어진다.

```mermaid
flowchart TD
    A["같은 네임스페이스
front-end-svc:80"]:::base -->|port 80| S["Service
front-end-svc"]:::op
    B["노드 주소로 접속
노드 IP:30130"]:::base -->|NodePort 30130| S
    S -->|targetPort 80| P["선택된 파드
nginx:80"]:::ok
    classDef op fill:#e0edff,stroke:#3674ce,color:#103e82,stroke-width:1.5px
    classDef ok fill:#dcf8ee,stroke:#149174,color:#075b49,stroke-width:1.5px
    classDef base fill:#edf2f8,stroke:#718399,color:#24374e,stroke-width:1.5px
```

한 요청은 준비된 대상 파드 중 하나로 전달된다. 파드마다 별도의 NodePort를 지정할 필요가 없다. [Kubernetes의 NodePort 동작](https://kubernetes.io/docs/concepts/services-networking/service/#type-nodeport)

| 필드 | 작성 위치 | 이번 문제에서의 의미 |
| --- | --- | --- |
| `containerPort: 80` | Deployment의 컨테이너 | nginx가 컨테이너에서 사용하는 포트를 표시한다. |
| `port: 80` | Service | 클러스터 안에서 Service에 접속할 때 쓰는 포트다. |
| `targetPort: 80` | Service | Service가 요청을 전달할 파드 쪽 포트다. |
| `nodePort` | Service | 노드 주소로 접속할 때 쓰는 포트다. YAML에서 생략하면 자동 할당된다. |

**`containerPort`를 추가하면 nginx 설정도 바뀔까?** 이 필드는 컨테이너가 사용하는 포트를 Kubernetes에 알려 준다. 실제로 요청을 받으려면 nginx가 그 포트에서 실행 중이어야 한다. 이 문제에서는 기존 nginx가 쓰는 80번 포트를 명시하라고 했으므로 Deployment 수정까지 해야 한다. [Pod API의 컨테이너 포트 설명](https://kubernetes.io/docs/reference/kubernetes-api/core/pod-v1/)

### 80/tcp인데 YAML에 protocol이 없는 이유

컨테이너 포트와 Service 포트 모두 `protocol`의 기본값은 `TCP`다. 따라서 제공된 해설처럼 포트 번호만 적어도 `80/tcp` 조건을 충족한다. [컨테이너 포트의 기본 프로토콜](https://kubernetes.io/docs/reference/kubernetes-api/core/pod-v1/) · [Service 포트의 기본 프로토콜](https://kubernetes.io/docs/reference/kubernetes-api/core/service-v1/)

## Part 3. 명령어와 YAML 읽기

### Deployment에서 ports를 어디에 넣을까?

```yaml
- name: nginx
  ports:
    - containerPort: 80
```

수정할 위치는 `spec.template.spec.containers` 목록에서 `name: nginx`인 항목이다. 이미 있는 `name`과 같은 깊이에 `ports`를 둔다. `ports` 아래에는 여러 포트를 적을 수 있으므로 `containerPort` 앞에 `-`를 붙인다.

> #### 편집 화면에서 찾을 두 위치
>
> - **`spec.template.metadata.labels`** · Service에 옮겨 적을 파드 라벨을 읽는다.
> - **`spec.template.spec.containers`** · 기존 `nginx` 컨테이너를 찾아 포트 두 줄을 추가한다.

### type과 nodePort의 차이

```yaml
spec:
  type: NodePort
  selector:
    app: front-end
  ports:
    - port: 80
      targetPort: 80
```

`type: NodePort`는 노드 주소로도 접속할 수 있게 만드는 설정이다. 소문자 `n`으로 시작하는 `nodePort`는 노드에서 사용할 **숫자**를 지정하는 필드다. 문제에는 숫자가 없으므로 `type`만 정하고 `nodePort` 줄은 생략한다.

`port`와 `targetPort`는 같은 목록 항목에 있어야 한다. `targetPort` 앞에 `-`를 하나 더 붙이면 서로 다른 포트 항목으로 나뉜다.

### 명령어의 구성 요소

| 구문 | 이번 문제에서 하는 일 |
| --- | --- |
| `k edit deploy` | 기존 Deployment를 편집기로 연다. `k`는 `kubectl`의 별칭이다. |
| `-n sp-culator` | 작업할 네임스페이스를 정한다. |
| `k apply -f -` | `-f` 뒤의 `-`는 적용할 YAML을 표준 입력에서 읽으라는 뜻이다. |
| `<<EOF`와 `EOF` | 셸이 두 표시 사이의 YAML을 명령에 전달한다. 마지막 `EOF`는 줄 맨 앞에 단독으로 쓴다. |
| `k get ... svc` | Service의 유형과 포트를 조회한다. `svc`는 `service`의 줄임말이다. |
| `k get ... endpointslices` | Service가 전달 대상으로 찾은 파드의 주소와 포트를 확인한다. |

## Part 4. 문제 해결 전략

### 편집기를 닫기 전에 라벨을 기억한다

이 문제에서 다시 조회하는 시간을 줄이려면 Deployment를 열었을 때 파드 라벨과 컨테이너 이름을 함께 확인한다.

> #### 편집기에서 Service YAML로 가져갈 값
>
> | Deployment에서 찾은 값 | Service에 넣을 값 |
> | --- | --- |
> | 네임스페이스 `sp-culator` | `metadata.namespace: sp-culator` |
> | nginx가 사용하는 `80`번 포트 | `targetPort: 80` |
> | **파드 라벨 `app: front-end`** | **`selector` 아래 `app: front-end`** |

Service 이름은 지문의 `front-end-svc`를 쓴다. 여기까지 정했으면 Service를 생성하고 출력에서 자동 할당된 번호를 찾으면 된다.

## Part 5. 공식 문서 탐색

| 막힌 부분 | 문서에서 찾을 영어 |
| --- | --- |
| 컨테이너 포트 들여쓰기 | [Deployments](https://kubernetes.io/docs/concepts/workloads/controllers/deployment/)에서 `containerPort: 80`을 찾고 바로 위 `ports`의 위치를 본다. |
| NodePort Service YAML | [Service](https://kubernetes.io/docs/concepts/services-networking/service/)에서 `type: NodePort`를 검색한다. |
| Service와 파드의 연결 확인 | [Debug Services](https://kubernetes.io/docs/tasks/debug/debug-application/debug-service/)에서 `kubectl get endpointslices`를 찾는다. |

**문서 적용 연습** · 공식 예시에는 `nodePort: 30007`과 `app.kubernetes.io/name: MyApp`이 있다. 이 문제에 적용할 때 두 줄을 어떻게 처리할까?

> **정답 및 해설** · 지정된 노드 포트 번호가 없으므로 `nodePort: 30007`은 생략한다. `selector` 아래에는 현재 파드의 실제 라벨인 `app: front-end`를 적는다. `type: NodePort`는 유지한다.

시험용 브라우저의 Kubernetes 문서 자체 검색을 이용하고 외부 검색 결과는 열지 않는다. [Linux Foundation 허용 자료](https://docs.linuxfoundation.org/tc-docs/certification/certification-resources-allowed) · [시험 환경의 k 별칭](https://docs.linuxfoundation.org/tc-docs/certification/tips-cka-and-ckad)

2026년 12월 29일 확인 기준으로 [CKA 시험 환경](https://docs.linuxfoundation.org/tc-docs/certification/faq-cka-ckad-cks)은 v1.37, [Kubernetes 최신 릴리스](https://kubernetes.io/releases/)는 v1.38.0이다. [CKA 커리큘럼](https://github.com/cncf/curriculum/blob/main/cka/README.md)에서는 Services & Networking 영역의 Service 유형과 엔드포인트 사용에 해당한다.

## Part 6. 실전 풀이

먼저 문제에서 지정한 호스트로 접속한다.

```bash
ssh cka0001
```

### 1단계. 기존 Deployment에 containerPort 추가

```bash
k edit deploy -n sp-culator front-end
```

기존 파드 템플릿의 라벨이 `app: front-end`인지 확인한다. 이어서 `name: nginx`인 컨테이너를 찾고 **`ports:`와 `- containerPort: 80` 두 줄만 추가**한다.

```yaml
spec:
  template:
    metadata:
      labels:
        app: front-end
    spec:
      containers:
        - image: nginx:1.14.2
          imagePullPolicy: IfNotPresent
          name: nginx
          ports:
            - containerPort: 80
```

위 코드는 편집 화면의 일부다. 기존 이미지, 라벨, 다른 설정은 그대로 둔다. 저장하고 편집기를 닫으면 Deployment가 변경된 파드 템플릿을 반영한다.

### 2단계. NodePort Service 생성

```bash
k apply -f - <<EOF
apiVersion: v1
kind: Service
metadata:
  name: front-end-svc
  namespace: sp-culator
spec:
  type: NodePort
  selector:
    app: front-end
  ports:
    - port: 80
      targetPort: 80
EOF
```

생성에 성공했을 때의 출력 예시다.

```text
service/front-end-svc created
```

> #### 생성 YAML에서 놓치기 쉬운 두 곳
>
> - **`selector`** · 1단계에서 확인한 파드 라벨을 그대로 쓴다. Service의 `selector` 아래에는 `matchLabels`를 추가하지 않는다.
> - **`ports`** · `port: 80`과 `targetPort: 80`을 한 쌍으로 둔다. 노드 포트 번호는 다음 단계에서 확인한다.

### 3단계. Service 생성과 할당된 노드 포트 확인

```bash
k get -n sp-culator svc front-end-svc
```

강의 자료의 노드 포트 번호를 사용한 출력 예시다. 실제 번호는 다를 수 있다.

```text
NAME            TYPE       CLUSTER-IP    EXTERNAL-IP   PORT(S)        AGE
front-end-svc   NodePort   10.96.12.34   <none>        80:30130/TCP   8s
```

`TYPE`이 `NodePort`인지 확인하고 `PORT(S)`를 읽는다.

```text
80 : 30130 / TCP
│      │      └─ 프로토콜
│      └──────── 노드로 접속할 때 사용할 번호
└─────────────── Service 포트
```

여기서 `80:30130`의 두 숫자는 각각 `port`와 `nodePort`다. 파드 쪽 `targetPort`는 이 열에 따로 표시되지 않는다.

### 4단계. 호출하거나 EndpointSlice 확인

강의 해설은 두 가지 확인 방법을 제시한다. 각 방법으로 확인할 수 있는 내용이 다르다.

**방법 A · nginx 응답 확인**

강의 실습처럼 현재 노드에서 `localhost`로 NodePort에 접근할 수 있고 3단계의 번호가 `30130`이라면 다음과 같이 호출한다.

```bash
curl localhost:30130
```

`30130`을 실제 조회한 번호로 바꾼다. nginx 기본 설정이라면 환영 페이지의 HTML을 볼 수 있다. 여기서는 nginx의 80번 포트로 HTTP 요청을 보내며, TLS를 따로 설정하지 않았다.

`localhost`를 통한 NodePort 접속은 클러스터 설정에 따라 제한될 수 있다. 접속되지 않으면 접근 가능한 노드 IP로 호출한다. 예를 들어 노드 IP가 `192.168.56.40`이면 `curl http://192.168.56.40:30130`을 사용한다. [Kubernetes의 localhost NodePort 동작](https://kubernetes.io/docs/reference/networking/virtual-ips/)

**방법 B · Service가 선택한 파드 확인**

EndpointSlice는 Service가 요청을 전달할 대상의 주소와 포트 등을 담는 리소스다.

```bash
k get -n sp-culator endpointslices
```

```text
NAME                  ADDRESSTYPE   PORTS   ENDPOINTS                 AGE
front-end-svc-abcde   IPv4          80      10.244.1.7,10.244.2.8     12s
```

위 예시에서는 `front-end-svc`에 파드 주소 두 개가 등록되어 있고, 파드 쪽 포트는 `80`이다. `ENDPOINTS`가 비어 있으면 Service의 `selector`와 파드 라벨이 같은지 먼저 살펴본다. [Service와 EndpointSlice 연결 확인](https://kubernetes.io/docs/tasks/debug/debug-application/debug-service/)

> #### 두 확인 방법으로 알 수 있는 것
>
> - **curl** · 노드 포트로 요청을 보냈을 때 nginx가 실제 응답하는지 확인한다.
> - **EndpointSlice** · Service가 어떤 파드 주소와 포트를 대상으로 찾았는지 확인한다. 이 조회만으로 외부 접속 성공까지 판단할 수는 없다.

## Part 7. 능동적 복습

각 질문의 답을 한 문장으로 먼저 말해 보자.

**1. `existing container nginx`를 읽으면 편집 화면의 어디를 찾아야 할까?**

> **정답 및 해설** · `spec.template.spec.containers` 목록에서 `name: nginx`를 찾는다. 그 항목에 `ports`와 `containerPort: 80`을 추가한다.

**2. Service가 파드를 찾으려면 Deployment에서 어떤 값을 가져와야 할까?**

> **정답 및 해설** · `spec.template.metadata.labels`에 있는 파드 라벨을 읽는다. 이 문제에서는 `app: front-end`를 Service의 `spec.selector` 아래에 넣는다.

**3. `type: NodePort`를 적고도 `nodePort` 번호를 생략하는 이유는 무엇일까?**

> **정답 및 해설** · 지문은 노드 포트를 통한 접근을 요구하고 특정 번호는 지정하지 않았다. `type: NodePort`를 설정하면 Kubernetes가 사용 가능한 번호를 할당한다.

## Part 8. 실전 훈련

지문의 동사를 명령으로 바꾸고, 라벨과 포트를 YAML에 옮기는 순서로 연습한다. 마지막에는 영어 지문만 보고 전체 풀이를 작성한다.

### 훈련 1. 첫 명령과 수정 위치 떠올리기

> Reconfigure the existing Deployment front-end in namespace sp-culator to expose port 80/tcp of the existing container nginx.

기존 리소스를 여는 명령과 `nginx` 항목에 추가할 두 줄을 적어 보자.

#### 정답 및 해설

```bash
k edit deploy -n sp-culator front-end
```

```yaml
ports:
  - containerPort: 80
```

`Reconfigure`와 `existing`이 보이면 기존 Deployment를 연다. `ports`는 `name: nginx`와 같은 깊이에 놓는다. TCP가 기본값이므로 `protocol`은 생략할 수 있다.

### 훈련 2. 이름이 다른 경우 selector 고르기

아래 Deployment의 일부를 보고 Service의 `spec.selector`를 작성해 보자.

```yaml
metadata:
  name: front-end
  labels:
    team: shop
spec:
  template:
    metadata:
      labels:
        app: storefront
```

#### 정답 및 해설

```yaml
spec:
  selector:
    app: storefront
```

파드에 붙는 라벨은 `app: storefront`다. `front-end`는 Deployment 이름이고 `team: shop`은 Deployment 자체에 붙은 라벨이다.

### 훈련 3. 포트 번호가 서로 다를 때 연결하기

컨테이너는 `8080`에서 요청을 받는다. 클러스터 안에서는 Service의 `80`번 포트로 접속해야 한다. 노드 주소로도 접속할 수 있게 하고, 노드 포트 번호는 자동으로 할당받는다. Service의 `type`과 `ports` 부분을 작성해 보자.

#### 정답 및 해설

```yaml
spec:
  type: NodePort
  ports:
    - port: 80
      targetPort: 8080
```

Service가 받는 번호는 `port`에, 파드로 전달할 번호는 `targetPort`에 적는다. `nodePort`는 생략한다.

### 훈련 4. Service 초안에서 세 군데 고치기

파드 라벨이 `app: front-end`이고 nginx는 80번 포트를 사용한다. 아래 초안에는 파드 선택 조건, 전달 포트, 노드 포트 할당 방식에 한 가지씩 수정할 부분이 있다. 노드 포트는 자동으로 할당받아야 한다.

```yaml
spec:
  type: NodePort
  selector:
    app: front-end-svc
  ports:
    - port: 80
      targetPort: 8080
      nodePort: 30007
```

#### 정답 및 해설

```yaml
spec:
  type: NodePort
  selector:
    app: front-end
  ports:
    - port: 80
      targetPort: 80
```

`selector`에는 파드 라벨을 넣고 `targetPort`를 nginx가 쓰는 `80`으로 맞춘다. 지정된 번호를 요청하는 `nodePort: 30007` 줄은 삭제한다.

### 훈련 5. 지문만 보고 풀기

> You must connection to the correct host.  
> Failure to do so may result in a zero score.

```text
[candidate@base] $ ssh cka0001
```

**TASK**

> Reconfigure the existing **Deployment front-end** in namespace **sp-culator** to expose **port 80/tcp** of the existing container nginx.
>
> Create a new **Service** named **front-end-svc** exposing the container **port 80/tcp**.
>
> Configure the new **Service** to also expose the individual pods via & **NodePort**

#### 정답 및 해설

```bash
ssh cka0001
```

**① 기존 Deployment 수정**

```bash
k edit deploy -n sp-culator front-end
```

파드 라벨을 확인한 다음 기존 `nginx` 컨테이너에 다음 두 줄을 추가하고 저장한다.

```yaml
ports:
  - containerPort: 80
```

**② Service 생성**

파드 라벨이 `app: front-end`일 때의 답이다.

```bash
k apply -f - <<EOF
apiVersion: v1
kind: Service
metadata:
  name: front-end-svc
  namespace: sp-culator
spec:
  type: NodePort
  selector:
    app: front-end
  ports:
    - port: 80
      targetPort: 80
EOF
```

**③ Service 생성 확인**

```bash
k get -n sp-culator svc front-end-svc
```

**④ 호출 또는 EndpointSlice 확인**

출력이 `80:30130/TCP`이고 노드에서 `localhost` 접속이 가능한 경우 다음과 같이 호출한다. 실제로는 조회한 노드 포트 번호를 쓴다.

```bash
curl localhost:30130
```

또는 Service와 연결된 파드 주소와 포트를 확인한다.

```bash
k get -n sp-culator endpointslices
```

기존 컨테이너에 포트를 선언하고, 파드 라벨로 연결되는 NodePort Service 하나를 만들면 지문의 세 요구사항을 충족한다.

## Part 9. 최종 복습

> #### 지문을 읽고 떠올릴 세 가지
>
> - **기존 컨테이너** · `nginx` 항목에 `containerPort: 80`을 추가한다.
> - **기존 파드** · 파드 라벨 `app: front-end`를 Service의 `selector`로 사용한다.
> - **노드로 접속** · `type: NodePort`를 지정하고 자동 할당된 번호를 조회한다.

- [ ] `sp-culator`의 기존 Deployment `front-end`를 수정했다.
- [ ] `nginx` 컨테이너에 `containerPort: 80`을 추가했다.
- [ ] 같은 네임스페이스에 `front-end-svc`를 생성했다.
- [ ] Service의 `selector`와 파드 라벨이 일치한다.
- [ ] `type: NodePort`이고 `port`와 `targetPort`가 모두 `80`이다.
- [ ] nginx 응답 또는 EndpointSlice의 대상 주소와 포트를 확인했다.

**한 문장 복습** · Service는 라벨로 파드를 찾고 `targetPort`로 요청을 전달한다. 노드에서 접속할 번호는 `PORT(S)`의 콜론 뒤에서 읽는다.
