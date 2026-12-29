---
title: "[CKA] Ingress"
description: "Ingress 문제해설"
pubDate: "2026-12-29"
slug: "cka-ingress"
topic: "cloud-native/kubernetes/cka"
category: "CKA"
tags: []
draft: false
---

# CKA 실전 4-2 | Ingress로 example.org/echo 요청을 Service에 연결하기

접속 주소는 `http://example.org/echo`인데 강의 해설의 YAML에는 `path: /`가 적혀 있다. 이 규칙으로 어떻게 `/echo` 요청을 받을 수 있을까?

**`/echo`는 클라이언트가 요청한 경로이고, `/`는 Ingress가 요청을 받아들일 범위의 시작점이다.** `pathType: Prefix`와 함께 쓰면 `example.org`로 들어온 모든 경로가 이 규칙과 일치한다. 그중 하나가 `/echo`다.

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

**Quick Reference** · [Ingress](https://kubernetes.io/docs/concepts/services-networking/ingress/) · [Deployment](https://kubernetes.io/docs/concepts/workloads/controllers/deployment/) · [Service](https://kubernetes.io/docs/concepts/services-networking/service/)

> You must connection to the correct host.  
> Failure to do so may result in a zero score.

```text
[candidate@base] $ ssh cka0001
```

**TASK**

> Create a new **Ingress** resource **echo** in the **echo-sound namespace**.
>
> - Exposing **Service echoserver-service** on `http://example.org/echo` using **Service port 8080**.
> - The availability of Service echoserver-service can be checked using the following command, which should return **200**:

```text
[candidate@cka0001]$ curl -o /dev/null -s -w "%{http_code}\n" http://example.org/echo
```

### 지문에서 이름 세 개 구분하기

> #### echo가 들어간 세 이름의 역할
>
> - **echo** · 새로 만들 Ingress의 이름이다. `metadata.name`에 넣는다.
> - **echo-sound** · Ingress와 기존 Service가 속할 네임스페이스다. `metadata.namespace`에 넣는다.
> - **echoserver-service** · 요청을 전달할 기존 Service다. `backend.service.name`에 넣는다.

`Create a new Ingress`에서 생성 대상이 정해진다. `Exposing Service`는 기존 Service에 접속할 수 있도록 경로를 연결하라는 뜻이다. Deployment와 Service는 그대로 사용한다.

| 지문의 단서 | 풀이에 사용할 값 |
| --- | --- |
| `on http://example.org/echo` | 요청 호스트 `example.org`, 확인할 경로 `/echo` |
| `using Service port 8080` | 전달 대상 `echoserver-service:8080` |
| `should return 200` | 요청이 성공했을 때 기대하는 HTTP 상태 코드 |

지문에는 IngressClass 이름이 없다. 강의 환경에서는 `nginx`를 사용한다. 실제 풀이에서는 먼저 클래스 목록을 확인한다.

## Part 2. 핵심 개념

### 요청은 어떻게 파드까지 갈까?

Ingress는 HTTP 요청의 호스트와 경로를 보고 어느 Service로 보낼지 정하는 규칙이다. Ingress 컨트롤러는 이 규칙을 읽어 실제 요청을 처리한다.

```mermaid
flowchart TD
    A["요청 · example.org/echo"]:::base --> B{"호스트
일치?"}:::check
    B -->|아니요| C["이 규칙과 불일치"]:::stop
    B -->|예| D["경로 일치
/echo는 / 아래의 경로"]:::cfg
    D --> E["Service
echoserver-service:8080"]:::op
    E --> F["대상 파드"]:::ok
    classDef op fill:#e0edff,stroke:#3674ce,color:#103e82,stroke-width:1.5px
    classDef cfg fill:#eee9ff,stroke:#8761d6,color:#4a2686,stroke-width:1.5px
    classDef ok fill:#dcf8ee,stroke:#149174,color:#075b49,stroke-width:1.5px
    classDef stop fill:#ffe7e9,stroke:#d55367,color:#902137,stroke-width:1.5px
    classDef check fill:#fff1cc,stroke:#cc8118,color:#82410c,stroke-width:1.5px
    classDef base fill:#edf2f8,stroke:#718399,color:#24374e,stroke-width:1.5px
```

이 규칙의 호스트는 `example.org`이고 경로 조건은 `/`와 `Prefix`다. 다른 호스트로 보낸 요청은 이 규칙을 통과하지 않는다.

클라이언트는 주소에 `:8080`을 붙이지 않는다. `8080`은 Ingress가 요청을 넘길 **Service의 포트**다.

### 왜 /echo 요청이 루트 경로 규칙에 일치할까?

`Prefix`는 경로를 `/` 단위로 나누어 앞부분이 일치하는지 확인한다. 루트 경로인 `/`부터 허용하면 그 아래의 모든 경로가 포함된다. 이 규칙은 요청을 보낼 곳을 정하며, `/echo`를 `/`로 바꾸지 않는다.

| 요청 주소 | 호스트 일치 | `/` + `Prefix` 일치 | 이 규칙으로 전달 |
| --- | --- | --- | --- |
| `example.org/echo` | 예 | 예 | 예 |
| `example.org/echo/test` | 예 | 예 | 예 |
| `example.org/admin` | 예 | 예 | 예 |
| `other.org/echo` | 아니요 | 예 | 아니요 |

> #### 경로 범위를 결정하는 두 가지 단서
>
> - **이번 강의 해설** · `path: /`와 `pathType: Prefix`로 `example.org`의 모든 경로를 받는다. 문제는 그중 `/echo`의 응답을 확인한다.
> - **정확히 /echo만 허용하라는 조건이 있다면** · `path: /echo`와 `pathType: Exact`를 쓴다. 이 경우 `/echo/test`는 일치하지 않는다.

[공식 문서의 경로 비교 예시](https://kubernetes.io/docs/concepts/services-networking/ingress/#path-types)에서도 `/`에 `Prefix`를 적용하면 모든 경로가 일치하는 것을 확인할 수 있다.

### IngressClass는 왜 확인할까?

클러스터에는 여러 Ingress 컨트롤러가 있을 수 있다. IngressClass는 Ingress 규칙을 처리할 컨트롤러를 지정하는 데 쓰인다. `kubectl get ingressclass` 결과에서 **NAME 열**의 값을 가져와 `spec.ingressClassName`에 적는다.

앞 문제에서 사용한 `GatewayClass`와 이름이 같아도 리소스 종류가 다르다. 이번에 조회할 대상은 `IngressClass`다. [Kubernetes Ingress 공식 문서](https://kubernetes.io/docs/concepts/services-networking/ingress/)

## Part 3. 명령어와 YAML 읽기

### k apply -f - 뒤에 YAML을 바로 적는 이유

```text
k apply -f - <<EOF
  여기에 적용할 YAML을 입력
EOF
```

| 구성 요소 | 역할 |
| --- | --- |
| `k` | 시험 환경에서 제공하는 `kubectl`의 별칭이다. |
| `apply` | YAML에 정의한 리소스를 생성하거나 갱신한다. |
| `-f -` | `-f`로 입력을 지정한다. 뒤의 `-`는 표준 입력에서 내용을 읽으라는 뜻이다. |
| `<<EOF`와 `EOF` | 셸이 두 표시 사이에 있는 여러 줄을 명령에 전달한다. 마지막 `EOF`는 들여쓰기 없이 한 줄에 단독으로 쓴다. |

### rules 아래에서 요청 조건과 목적지 구분하기

```yaml
rules:
  - host: example.org
    http:
      paths:
        - path: /
          pathType: Prefix
          backend:
            service:
              name: echoserver-service
              port:
                number: 8080
```

> #### YAML의 들여쓰기를 따라 읽는 순서
>
> - **host** · 호스트 이름 `example.org`만 넣는다. `http://`와 요청 경로는 뺀다.
> - **path와 pathType** · 같은 경로 항목에 `/`와 `Prefix`를 함께 적는다.
> - **backend** · `path`와 같은 깊이에 놓고, 그 안의 `service`에 이름과 포트를 지정한다.

`host`와 `http`는 같은 규칙 안에 나란히 둔다. `paths`는 여러 경로를 담는 목록이므로 `path` 앞에 `-`가 붙는다.

> #### Service에서 구분할 두 포트
>
> - **port** · Ingress가 Service를 가리킬 때 참조한다. 이 문제의 `backend.service.port.number`에 적을 값은 `8080`이다.
> - **targetPort** · Service가 파드 쪽으로 요청을 보낼 때 사용한다.

Ingress와 참조할 Service는 같은 네임스페이스에 있어야 한다. 그래서 Ingress의 `metadata.namespace`에 `echo-sound`를 명시한다. [Ingress의 Service 참조 규칙](https://kubernetes.io/docs/reference/kubernetes-api/service-resources/ingress-v1/) · [Service 포트 설명](https://kubernetes.io/docs/concepts/services-networking/service/)

## Part 4. 문제 해결 전략

> #### YAML을 쓰기 전에 정할 세 가지
>
> - **누가 처리할까?** · IngressClass를 조회해 `nginx`를 확인한다.
> - **어떤 요청을 받을까?** · 호스트는 `example.org`다. 강의 해설처럼 `/`와 `Prefix`를 사용하면 `/echo`가 포함된다.
> - **어디로 보낼까?** · `echo-sound`에 있는 `echoserver-service`의 `8080`번 포트로 보낸다.

지문에 Service 이름과 포트가 주어져 있으므로, 처음부터 Deployment나 Service의 전체 YAML을 조회할 필요는 없다. 클래스 이름을 확인하고 Ingress를 생성한 다음 제공된 명령으로 응답을 확인한다.

## Part 5. 공식 문서 탐색

| 막힌 부분 | 문서에서 찾을 내용 |
| --- | --- |
| Ingress의 기본 구조 | [Ingress](https://kubernetes.io/docs/concepts/services-networking/ingress/)에서 `minimal-ingress`를 찾는다. |
| 호스트 조건과 경로 범위 | 같은 문서의 `Ingress rules`와 `Path types`를 읽는다. |
| 터미널에서 YAML 바로 적용하기 | [kubectl apply](https://kubernetes.io/docs/reference/kubectl/generated/kubectl_apply/)에서 `-f -`를 찾는다. |

**문서 적용 연습** · 공식 `minimal-ingress` 예시에서는 `rules` 아래에 바로 `- http:`가 나온다. `example.org`에서만 요청을 받으려면 어디에 어떤 줄을 추가할까?

> **정답 및 해설** · `rules`의 첫 항목을 `- host: example.org`로 시작하고, 다음 줄에 `http:`를 `host`와 같은 깊이로 놓는다. `http` 앞에도 `-`를 쓰면 서로 다른 규칙으로 분리된다.

시험용 브라우저에서 Kubernetes 문서 자체 검색을 사용할 수 있다. 외부 검색 결과는 열지 않는다. [Linux Foundation 허용 자료](https://docs.linuxfoundation.org/tc-docs/certification/certification-resources-allowed) · [시험 환경과 k 별칭](https://docs.linuxfoundation.org/tc-docs/certification/tips-cka-and-ckad)

2026년 12월 29일 확인 기준으로 [CKA 시험 환경](https://docs.linuxfoundation.org/tc-docs/certification/faq-cka-ckad-cks)은 v1.37, [Kubernetes 최신 릴리스](https://kubernetes.io/releases/)는 v1.38.0이다. 이 문제는 [CKA 커리큘럼](https://github.com/cncf/curriculum/blob/main/cka/README.md)의 Services & Networking 영역 중 Ingress 컨트롤러와 Ingress 리소스 사용에 해당한다.

## Part 6. 실전 풀이

지정된 호스트로 접속한다.

```bash
ssh cka0001
```

### 1단계. IngressClass 이름 확인

```bash
kubectl get ingressclass
```

강의 환경의 `NAME` 열에서 `nginx`를 확인한다. `CONTROLLER` 열의 긴 식별자와 구분한다.

### 2단계. echo Ingress 생성

```bash
k apply -f - <<EOF
apiVersion: networking.k8s.io/v1
kind: Ingress
metadata:
  name: echo
  namespace: echo-sound
spec:
  ingressClassName: nginx
  rules:
    - host: example.org
      http:
        paths:
          - path: /
            pathType: Prefix
            backend:
              service:
                name: echoserver-service
                port:
                  number: 8080
EOF
```

생성에 성공하면 다음과 같은 메시지가 나온다.

```text
ingress.networking.k8s.io/echo created
```

> #### 생성한 규칙을 두 줄로 읽기
>
> - **요청 조건** · `example.org`로 들어오는 요청 중 `/`로 시작하는 경로가 일치한다. `/echo`도 여기에 포함된다.
> - **전달 대상** · 해당 요청을 같은 네임스페이스에 있는 `echoserver-service:8080`으로 보낸다.

### 3단계. 문제에서 제공한 명령으로 응답 확인

```bash
curl -o /dev/null -s -w "%{http_code}\n" http://example.org/echo
```

기대하는 출력은 다음 한 줄이다.

```text
200
```

`created`는 리소스가 생성됐다는 뜻이다. `200`은 지정한 주소로 보낸 HTTP 요청이 성공했다는 뜻이다. 지문에 명령이 주어지므로 옵션을 외울 필요는 없다. `-o /dev/null`은 응답 본문을 버리고, `-s`는 진행 표시와 오류 메시지를 숨긴다. `-w "%{http_code}\n"`은 HTTP 상태 코드를 출력하고 줄을 바꾼다. [curl 옵션 설명](https://curl.se/docs/manpage.html)

## Part 7. 능동적 복습

답을 읽기 전에 각 질문에 한 문장으로 답해 보자.

**1. `kubectl get ingressclass` 출력에서 어느 값을 어디에 옮길까?**

> **정답 및 해설** · `NAME` 열에서 사용할 클래스 이름을 찾아 `spec.ingressClassName`에 적는다. 강의 예시의 값은 `nginx`다.

**2. Ingress 이름이 `echo`이기 때문에 `/echo` 요청이 전달되는 걸까?**

> **정답 및 해설** · `metadata.name`은 리소스를 식별하는 이름이다. 이 요청이 전달되는 이유는 호스트가 `example.org`와 일치하고 `/echo`가 `/`의 `Prefix` 범위에 들어가기 때문이다.

**3. `8080`은 어디에 적고, 어떤 리소스의 포트를 뜻할까?**

> **정답 및 해설** · `backend.service.port.number`에 적는다. 이는 요청을 전달할 `echoserver-service`의 Service 포트다.

## Part 8. 실전 훈련

처음에는 이름과 위치를 구분한다. 이어서 YAML의 요청 조건과 목적지를 채우고, 마지막에는 지문만 보고 전체 풀이를 작성한다.

### 훈련 1. 이름 세 개를 제자리에 넣기

> Create a new Ingress resource echo in the echo-sound namespace. Expose the Service echoserver-service.

`metadata.name`, `metadata.namespace`, `backend.service.name`에 넣을 값을 순서대로 떠올려 보자.

#### 정답 및 해설

| 필드 | 값 | 찾는 단서 |
| --- | --- | --- |
| `metadata.name` | `echo` | 새로 만드는 Ingress |
| `metadata.namespace` | `echo-sound` | 리소스가 속한 네임스페이스 |
| `backend.service.name` | `echoserver-service` | 요청을 전달할 기존 Service |

### 훈련 2. 요청 주소를 YAML로 옮기기

`http://example.org/echo` 요청을 받아야 한다. 강의 해설처럼 이 호스트의 모든 경로를 받을 수 있게 세 빈칸을 채워 보자.

```yaml
rules:
  - host: ___
    http:
      paths:
        - path: ___
          pathType: ___
```

#### 정답 및 해설

```yaml
rules:
  - host: example.org
    http:
      paths:
        - path: /
          pathType: Prefix
```

`host`에는 도메인만 넣는다. 모든 경로를 포함하려면 `/`에서 시작하는 `Prefix` 규칙을 사용한다. 요청 경로가 `/echo`여도 이 조건을 만족한다.

### 훈련 3. Service 포트와 파드 포트가 다르다면

이번에는 Service의 설정이 아래와 같다. Ingress의 `backend.service`에 어떤 이름과 포트 번호를 넣을까?

```yaml
metadata:
  name: catalog
spec:
  ports:
    - port: 80
      targetPort: 8080
```

#### 정답 및 해설

```yaml
backend:
  service:
    name: catalog
    port:
      number: 80
```

Ingress는 Service의 `port`를 참조한다. `8080`은 Service가 파드 쪽으로 보낼 때 사용하는 `targetPort`다.

### 훈련 4. 공식 예시를 고치다 생긴 들여쓰기 오류 찾기

다음은 `rules`의 일부다. `example.org`에서 오는 요청에만 경로 조건을 적용하려고 한다. 하이픈 하나를 어디에서 지워야 할까?

```yaml
rules:
  - host: example.org
  - http:
      paths:
        - path: /
          pathType: Prefix
```

#### 정답 및 해설

```yaml
rules:
  - host: example.org
    http:
      paths:
        - path: /
          pathType: Prefix
```

`http` 앞의 `-`를 공백으로 바꿔 `host`와 같은 열에 맞춘다. 그래야 호스트와 HTTP 경로가 하나의 규칙으로 묶인다. `paths` 아래 `- path: /`는 별도의 목록을 시작하므로 그대로 둔다.

### 훈련 5. 지문만 보고 풀기

> You must connection to the correct host.  
> Failure to do so may result in a zero score.

```text
[candidate@base] $ ssh cka0001
```

**TASK**

> Create a new **Ingress** resource **echo** in the **echo-sound namespace**.
>
> - Exposing **Service echoserver-service** on `http://example.org/echo` using **Service port 8080**.
> - The availability of Service echoserver-service can be checked using the following command, which should return **200**:

```text
[candidate@cka0001]$ curl -o /dev/null -s -w "%{http_code}\n" http://example.org/echo
```

#### 정답 및 해설

```bash
ssh cka0001
```

**① IngressClass 이름 확인**

```bash
kubectl get ingressclass
```

**② Ingress 생성**

강의 환경처럼 클래스 이름이 `nginx`인 경우 아래 YAML을 적용한다.

```bash
k apply -f - <<EOF
apiVersion: networking.k8s.io/v1
kind: Ingress
metadata:
  name: echo
  namespace: echo-sound
spec:
  ingressClassName: nginx
  rules:
    - host: example.org
      http:
        paths:
          - path: /
            pathType: Prefix
            backend:
              service:
                name: echoserver-service
                port:
                  number: 8080
EOF
```

**③ 적용 확인**

```bash
curl -o /dev/null -s -w "%{http_code}\n" http://example.org/echo
```

기대하는 결과는 `200`이다. `example.org`라는 호스트와 `/`의 `Prefix` 조건을 모두 만족한 `/echo` 요청이 `echoserver-service:8080`으로 전달된다.

## Part 9. 최종 복습

> #### 세 단계로 떠올리기
>
> - **클래스 확인** · `kubectl get ingressclass`에서 `NAME`을 읽는다.
> - **Ingress 생성** · `k apply -f -`로 호스트, 경로, 전달 대상을 담은 YAML을 적용한다.
> - **응답 확인** · 지문에서 지정한 `http://example.org/echo`로 요청해 상태 코드 `200`을 확인한다.

- [ ] Ingress의 이름을 `echo`, 네임스페이스를 `echo-sound`로 지정했다.
- [ ] `ingressClassName`에 조회한 클래스 이름을 넣었다.
- [ ] `host: example.org`와 `http`를 같은 규칙에 넣었다.
- [ ] `path: /`와 `pathType: Prefix`를 함께 사용했다.
- [ ] 목적지를 `echoserver-service`의 Service 포트 `8080`으로 지정했다.

**한 문장 복습** · `/`와 `Prefix`는 `example.org`의 모든 경로를 포함하므로 지문에 나온 `/echo` 요청도 같은 Service로 전달된다.
