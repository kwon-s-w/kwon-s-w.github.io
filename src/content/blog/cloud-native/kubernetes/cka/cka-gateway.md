---
title: "[CKA] Gateway"
description: "gateway 문제해설"
pubDate: "2026-12-29"
slug: "cka-gateway"
topic: "cloud-native/kubernetes/cka"
category: "CKA"
tags: []
draft: false
---

# CKA 실전 4-2 | Ingress를 Gateway와 HTTPRoute로 전환하기

기존 Ingress를 열어 보니 인증서 이름은 `web-cert`, 서비스는 `web`, 포트는 `80`이다. 그런데 새 주소는 `https://gateway.web.k8s.local`이다. Gateway에 적을 포트는 `80`일까, `443`일까?

Gateway는 **HTTPS 443**에서 요청을 받는다. Gateway가 TLS 연결을 처리한 뒤 요청을 전달할 곳은 **Service web의 80번 포트**다. 두 포트가 쓰이는 위치를 구분하면 기존 Ingress 설정을 어디에 옮길지도 보인다.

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

**Quick Reference** · [Ingress](https://kubernetes.io/docs/concepts/services-networking/ingress/) · [Gateway](https://kubernetes.io/docs/concepts/services-networking/gateway/) · [GatewayAPI](https://gateway-api.sigs.k8s.io/)

> You must connection to the correct host.  
> Failure to do so may result in a zero score.

```text
[candidate@base] $ ssh cka0001
```

**TASK**

> Migrate an existing web application from Ingress to Gateway API.  
> We must maintain HTTP success.
>
> A **GatewayClass** named **nginx** is installed in the cluster.
>
> First, create a **Gateway** named **web-gateway** with hostname **gateway.web.k8s.local** that maintains the existing TLS and listener configuration from the existing Ingress resource named **web**.
>
> Next, create an **HTTPRoute** named **web-route** with hostname **gateway.web.k8s.local** that maintains the existing routing rules from the current Ingress resource named **web**.
>
> You can test your Gateway API configuration with the following command:

```text
[candidate@cka0001]$ curl -k https://gateway.web.k8s.local
```

> Finally, delete the existing Ingress resource named **web**.

### 무엇을 새로 만들고 무엇을 유지할까?

지문에서 `existing`이 여러 번 등장한다. 기존 Ingress의 설정을 먼저 읽어야 인증서와 요청 목적지를 그대로 옮길 수 있다. 반대로 접속할 호스트 이름은 지문에 새 값이 주어졌다.

> #### 지문의 세 단어가 정하는 작업 순서
>
> - **First** · `web-gateway`를 만든다. 새 주소에서 HTTPS 요청을 받고 기존 TLS 인증서를 사용한다.
> - **Next** · `web-route`를 만든다. 새 주소로 들어온 요청을 기존 경로 규칙에 따라 같은 Service로 보낸다.
> - **Finally** · 새 주소에서 애플리케이션이 정상 응답하는지 확인한 뒤 기존 Ingress `web`만 삭제한다.

| 값의 출처 | 찾아야 할 정보 |
| --- | --- |
| 문제에서 지정 | GatewayClass `nginx`, Gateway `web-gateway`, HTTPRoute `web-route` |
| 문제에서 지정 | 두 리소스에 사용할 새 호스트 `gateway.web.k8s.local` |
| 기존 Ingress에서 조회 | 네임스페이스, TLS Secret 이름, 경로와 매칭 방식, Service 이름과 포트 |

이 글에서는 함께 제공된 **Services & Networking 강의 자료 6쪽**에 맞춰 `default` 네임스페이스, Secret `web-cert`, 경로 `/`, Service `web:80`을 사용한다. 실제 환경에서는 `web` Ingress를 조회한 결과를 기준으로 옮긴다.

## Part 2. 핵심 개념

### Ingress 한 개가 하던 일을 어떻게 나눌까?

기존 Ingress에는 HTTPS 인증서 정보와 경로별 전달 규칙이 한데 들어 있다. 이번에는 요청을 **받는 설정**과 **보낼 곳을 정하는 규칙**을 나눠 작성한다.

```mermaid
flowchart LR
    I["Ingress
web"]:::base -->|TLS| G["Gateway
web-gateway"]:::op
    I -->|경로 /| R["HTTPRoute
web-route"]:::cfg
    classDef op fill:#e0edff,stroke:#3674ce,color:#103e82,stroke-width:1.5px
    classDef cfg fill:#eee9ff,stroke:#8761d6,color:#4a2686,stroke-width:1.5px
    classDef base fill:#edf2f8,stroke:#718399,color:#24374e,stroke-width:1.5px
```

기존 `ingress.web.k8s.local`을 새 주소 `gateway.web.k8s.local`로 바꾼다. Gateway는 기존 Secret `web-cert`로 HTTPS 443 요청을 받고, HTTPRoute의 `/` 규칙은 기존 Service `web:80`을 가리킨다.

> #### 세 리소스가 답하는 질문
>
> - **GatewayClass** · 어떤 구현을 사용할까? 클러스터에 설치된 `nginx`를 선택한다.
> - **Gateway** · 어느 주소와 포트에서 어떤 인증서로 받을까? HTTPS 리스너에 정한다.
> - **HTTPRoute** · 어떤 요청을 어디로 보낼까? 호스트와 경로를 보고 전달할 Service를 정한다.

HTTPRoute는 Gateway에 연결된 규칙이다. 규칙에 맞는 요청은 이미 존재하는 `web` Service로 전달된다. [Kubernetes의 Gateway API 개념](https://kubernetes.io/docs/concepts/services-networking/gateway/)

### HTTPS 요청인데 왜 HTTPRoute를 사용할까?

리스너(listener)는 Gateway가 요청을 받을 때 사용할 프로토콜, 포트, 호스트 등을 정하는 설정이다. `tls.mode: Terminate`는 클라이언트와 맺은 TLS 연결을 Gateway에서 끝내고 암호화된 요청을 풀어 읽는다는 뜻이다. 이제 `/` 같은 HTTP 경로를 읽을 수 있으므로 HTTPRoute 규칙을 적용할 수 있다. [Gateway API의 TLS 설정](https://gateway-api.sigs.k8s.io/guides/user-guides/tls/)

> #### 같은 요청이 거치는 두 포트
>
> | 요청 방향 | 포트를 적는 위치 |
> | --- | --- |
> | 클라이언트 → Gateway | `listeners[].port`에 HTTPS 포트 `443` |
> | **Gateway → Service** | **`backendRefs[].port`에 기존 Service 포트 `80`** |

`We must maintain HTTP success`는 전환한 뒤에도 웹 요청이 성공해야 한다는 뜻이다. 이 문장만 보고 HTTP 80 리스너를 추가할 필요는 없다. 강의 예시의 외부 접속은 HTTPS이고, `80`은 기존 Ingress의 서비스 포트다.

## Part 3. 명령어와 YAML 읽기

### Ingress에서 읽은 값을 어디에 옮길까?

아래는 강의 예시의 전환 결과에 맞춰 기존 Ingress에서 확인할 부분만 재구성한 YAML이다. 왼쪽 들여쓰기를 따라 `tls`와 `rules`를 따로 읽어 보자.

```yaml
spec:
  tls:
    - hosts:
        - ingress.web.k8s.local
      secretName: web-cert
  rules:
    - host: ingress.web.k8s.local
      http:
        paths:
          - path: /
            pathType: Prefix
            backend:
              service:
                name: web
                port:
                  number: 80
```

| 기존 Ingress에서 읽은 값 | 새로 적을 위치 |
| --- | --- |
| `tls[].secretName: web-cert` | Gateway 리스너의 `tls.certificateRefs[].name` |
| `pathType: Prefix`와 `path: /` | HTTPRoute의 `matches[].path` 안에 `type: PathPrefix`와 `value: /` |
| `service.name: web` | HTTPRoute의 `backendRefs[].name` |
| `service.port.number: 80` | HTTPRoute의 `backendRefs[].port` |

기존 `host`는 위 표에서 뺐다. 이 문제는 새 주소를 지정했기 때문이다. Gateway의 `hostname`과 HTTPRoute의 `hostnames`에 모두 `gateway.web.k8s.local`을 쓴다.

> #### 단수와 복수로 구분하는 호스트 작성법
>
> - **Gateway** · 리스너 하나의 `hostname`에는 호스트 이름 하나를 바로 적는다.
> - **HTTPRoute** · `hostnames`는 목록이다. 한 개만 써도 다음 줄에 `-`를 붙인다.

### 명령어에서 바뀌는 부분 읽기

이하 명령에서 `k`는 `kubectl`의 별칭이다. [CKA 시험 환경 안내](https://docs.linuxfoundation.org/tc-docs/certification/tips-cka-and-ckad)

| 구문 | 이번 문제에서 하는 일 |
| --- | --- |
| `kubectl get gatewayclass` | 클러스터에 설치된 GatewayClass 목록에서 `nginx`를 찾는다. |
| `k get ingress web` | 종류가 Ingress이고 이름이 `web`인 리소스를 읽는다. |
| `k get svc -A` | `svc`는 Service의 줄임말이다. `-A`로 모든 네임스페이스의 Service와 포트를 조회한다. |
| `-o yaml` | 목록에서 보기 어려운 Secret 이름과 경로별 목적지까지 펼쳐 본다. |
| `k apply -f - <<EOF` | 셸이 마지막 `EOF`까지의 YAML을 표준 입력으로 넘긴다. `-f -`는 그 입력을 읽어 적용한다. 마지막 `EOF`는 들여쓰기 없이 단독으로 적는다. |
| `k delete ingress web` | 같은 이름의 Service와 구분해 Ingress만 삭제한다. |

## Part 4. 문제 해결 전략

### 먼저 종이에 세 줄만 적는다면

GatewayClass `nginx`를 쓸 때, 점선 화살표를 따라 각 참조 필드에 적을 이름을 찾는다.

```mermaid
flowchart TD
    R["HTTPRoute · web-route"]:::cfg -. parentRefs .-> G["Gateway · web-gateway"]:::op
    R -. backendRefs .-> S["Service · web:80"]:::ok
    G -. certificateRefs .-> T["Secret · web-cert"]:::base
    classDef op fill:#e0edff,stroke:#3674ce,color:#103e82,stroke-width:1.5px
    classDef cfg fill:#eee9ff,stroke:#8761d6,color:#4a2686,stroke-width:1.5px
    classDef ok fill:#dcf8ee,stroke:#149174,color:#075b49,stroke-width:1.5px
    classDef base fill:#edf2f8,stroke:#718399,color:#24374e,stroke-width:1.5px
```

새 호스트는 Gateway의 `hostname`과 HTTPRoute의 `hostnames`에 모두 적는다. `parentRefs`는 HTTPRoute가 **어느 Gateway에 연결될지** 지정하는 필드다. `backendRefs`는 그 규칙에 맞는 요청을 **어느 Service로 보낼지** 지정한다.

> #### 이름을 넣기 전에 참조 방향부터 확인한다
>
> - **certificateRefs** · 인증서를 어디에서 읽을까? → Secret `web-cert`
> - **parentRefs** · 이 규칙을 어디에 붙일까? → Gateway `web-gateway`
> - **backendRefs** · 요청을 어디로 보낼까? → Service `web`

**시험 시간 절약** · 처음 Ingress를 조회한 화면을 남겨 두고 문서에서 Gateway와 HTTPRoute 예시를 한 번에 찾는다. 기존 경로가 여러 개라면 각 경로의 대상까지 모두 옮긴다. 삭제는 새 주소로 응답을 확인한 뒤 따로 실행한다.

## Part 5. 공식 문서 탐색

문제의 Quick Reference에서 **GatewayAPI**를 연다. [Migrating from Ingress](https://gateway-api.sigs.k8s.io/guides/getting-started/migrating-from-ingress/) 한 페이지에 기존 Ingress와 변환한 두 리소스가 순서대로 나온다.

| 찾을 내용 | 페이지 안에서 검색할 문자열 |
| --- | --- |
| Gateway 예시 | `Conversion Step 1`을 찾고 `protocol: HTTPS`가 있는 리스너를 본다. |
| HTTPRoute 예시 | `Conversion Step 2`를 찾고 `parentRefs`부터 `backendRefs`까지 읽는다. |
| 인증서 참조 방식 | [TLS Configuration](https://gateway-api.sigs.k8s.io/guides/user-guides/tls/)에서 `certificateRefs`를 찾는다. |
| 경로와 Service 연결 | [HTTP routing](https://gateway-api.sigs.k8s.io/guides/user-guides/http-routing/)에서 `backendRefs`를 찾는다. |

**문서 적용 연습** · 공식 전환 예시에는 HTTP와 HTTPS 리스너가 모두 있고, 경로도 `/`와 `/orders`가 있다. 강의 예시를 풀 때 어느 부분을 가져올까?

> **정답 및 해설** · Gateway에서는 HTTPS 443 리스너를 가져와 인증서 이름을 `web-cert`로 바꾼다. HTTPRoute에서는 `/` 규칙을 가져와 목적지를 `web:80`으로 바꾼다. 공식 예시 전용 경로인 `/orders`는 제외한다.

CKA에서는 시험용 브라우저로 Gateway API 공식 문서를 열 수 있다. Kubernetes 문서 자체 검색을 이용할 때는 외부 검색 결과를 열지 않는다. [Linux Foundation 허용 자료](https://docs.linuxfoundation.org/tc-docs/certification/certification-resources-allowed)

2026년 12월 28일 확인 기준으로 [CKA 시험 환경](https://docs.linuxfoundation.org/tc-docs/certification/faq-cka-ckad-cks)은 v1.37, [Kubernetes 최신 릴리스](https://kubernetes.io/releases/)는 v1.38.0이다. 이 문제는 [CKA 커리큘럼](https://github.com/cncf/curriculum/blob/main/cka/README.md)의 Services & Networking 영역 중 Gateway API를 이용한 인바운드 트래픽 관리에 해당한다.

## Part 6. 실전 풀이

먼저 문제에서 지정한 호스트에 접속한다.

```bash
ssh cka0001
```

아래 풀이는 현재 네임스페이스가 `default`이고 기존 Ingress, Secret, Service가 모두 그곳에 있는 강의 환경을 기준으로 한다. 현재 네임스페이스에서 Ingress를 찾지 못하면 `k get ingress -A`로 네임스페이스를 찾고, 이후 해당 네임스페이스에서 조회·생성·삭제한다.

### 1단계. GatewayClass 이름 확인

```bash
kubectl get gatewayclass
```

`NAME` 열에서 `nginx`를 찾는다. 이 값은 Gateway의 `spec.gatewayClassName`에 들어간다. 이미 설치된 클래스를 사용하므로 GatewayClass를 새로 만들지 않는다.

### 2단계. 기존 Ingress 내용 확인

```bash
k get ingress web -o yaml
```

`spec.tls`에서 인증서를 찾고 `spec.rules`에서 경로와 목적지를 읽는다. 이번 예시에서 가져갈 값은 다음과 같다.

| 읽는 곳 | 확인한 값 | 옮길 곳 |
| --- | --- | --- |
| `tls` | Secret `web-cert` | Gateway의 인증서 참조 |
| `http.paths` | `Prefix`, `/` | HTTPRoute의 경로 조건 |
| `backend.service` | `web`, `80` | HTTPRoute의 목적지 |

강의 예시의 기존 주소인 `ingress.web.k8s.local`은 전환 전 응답을 비교할 때 쓴다. 새 리소스 두 개에는 `gateway.web.k8s.local`을 적는다.

### 3단계. Gateway 생성

```bash
k apply -f - <<EOF
apiVersion: gateway.networking.k8s.io/v1
kind: Gateway
metadata:
  name: web-gateway
spec:
  gatewayClassName: nginx
  listeners:
    - name: https
      protocol: HTTPS
      port: 443
      hostname: gateway.web.k8s.local
      tls:
        mode: Terminate
        certificateRefs:
          - kind: Secret
            group: ""
            name: web-cert
EOF
```

`listeners` 아래의 `name: https`는 리스너에 붙인 이름이고, `protocol: HTTPS`는 실제 통신 규약이다. `certificateRefs`에서 `kind: Secret`과 `group: ""`는 Kubernetes 기본 API 그룹의 Secret을 가리킨다. `name`에는 2단계에서 읽은 `web-cert`를 넣는다.

### 4단계. HTTPRoute 생성

```bash
k apply -f - <<EOF
apiVersion: gateway.networking.k8s.io/v1
kind: HTTPRoute
metadata:
  name: web-route
spec:
  parentRefs:
    - name: web-gateway
  hostnames:
    - "gateway.web.k8s.local"
  rules:
    - matches:
        - path:
            type: PathPrefix
            value: /
      backendRefs:
        - name: web
          port: 80
EOF
```

`parentRefs`에 `web-gateway`를 넣어 방금 만든 Gateway에 규칙을 연결한다. `PathPrefix`와 `/` 조합은 `/`뿐 아니라 `/login`처럼 그 아래 경로에도 일치한다. 일치한 요청은 `web` Service의 `80`번 포트로 전달된다.

**들여쓰기 확인** · `matches`와 `backendRefs`는 같은 규칙 안에 나란히 둔다. `matches`가 요청을 고르고 `backendRefs`가 그 요청의 목적지를 정한다.

### 5단계. 새 주소에서 응답 확인

```bash
k get svc -A
```

강의 실습의 출력에서 필요한 열만 남기면 다음과 같다.

```text
NAMESPACE      NAME                        TYPE        PORT(S)
default        web-gateway-nginx           NodePort    443:30682/TCP
ingress-nginx  ingress-nginx-controller    ClusterIP   80/TCP,443/TCP
```

> #### 443, 30682, 80은 각각 어디에 쓸까?
>
> - **443** · Gateway의 HTTPS 리스너 포트다. 위 출력에서는 Gateway를 노출하는 Service의 포트이기도 하다.
> - **30682** · 이 실습에서 노드에 열린 포트다. `443:30682/TCP`의 콜론 뒤 숫자를 읽는다.
> - **80** · 애플리케이션 Service `web`의 포트다. HTTPRoute의 `backendRefs`에 넣는다.

**문제지처럼 새 주소가 HTTPS 기본 포트로 연결되는 환경**에서는 지문에 주어진 명령을 사용한다.

```bash
curl -k https://gateway.web.k8s.local
```

**강의처럼 새 주소가 노드 IP를 가리키고 NodePort로 직접 접속하는 환경**에서는 아래 첫 줄의 `30682`를 실제 조회한 숫자로 바꾼다. 두 번째 줄은 기존 Ingress의 응답을 비교하는 용도다.

```bash
curl -k https://gateway.web.k8s.local:30682
curl -k https://ingress.web.k8s.local
```

새 주소는 환경에 맞는 한 가지 방식으로 호출하면 된다. `-k`는 이 실습에서 서버 인증서 검증을 건너뛴다. 응답 본문만으로 성공 여부가 모호하면 같은 명령에 `-i`를 추가해 `200 OK` 같은 성공 상태와 애플리케이션 내용을 함께 확인한다. [Kubernetes의 NodePort 설명](https://kubernetes.io/docs/concepts/services-networking/service/#type-nodeport) · [curl의 인증서 검증 옵션](https://curl.se/docs/sslcerts.html)

### 6단계. 기존 Ingress 삭제

**새 주소에서 정상 응답을 확인한 뒤에만** 다음 명령을 실행한다. 기존 주소에서만 성공하거나 새 주소에서 오류가 나면 삭제를 보류한다.

```bash
k delete ingress web
```

이름이 같은 `Service web`은 여전히 HTTPRoute가 사용한다. Secret `web-cert`도 Gateway가 계속 사용하므로 둘 다 남겨 둔다.

## Part 7. 능동적 복습

답을 보기 전에 한 문장으로 설명해 보자.

**1. 지문에서 `maintains the existing TLS`를 읽으면 어느 필드부터 찾을까?**

> **정답 및 해설** · 기존 Ingress의 `spec.tls[].secretName`을 찾는다. 여기에 있는 이름을 Gateway 리스너의 `tls.certificateRefs[].name`으로 옮기면 기존 인증서를 재사용할 수 있다.

**2. Gateway가 `443`에서 요청을 받는데도 HTTPRoute에 `80`을 적는 이유는 무엇일까?**

> **정답 및 해설** · `443`은 클라이언트 요청을 받는 HTTPS 리스너 포트다. HTTPRoute는 요청을 넘길 목적지를 지정하므로 기존 `web` Service의 포트인 `80`을 쓴다.

**3. `web`을 삭제한 뒤에도 `web`으로 요청을 보낼 수 있는 이유는 무엇일까?**

> **정답 및 해설** · 삭제한 리소스는 Ingress `web`이다. 같은 이름을 가진 Service `web`은 남아 있으며 HTTPRoute의 `backendRefs`가 이 Service를 가리킨다.

## Part 8. 실전 훈련

지문에서 필요한 값을 골라내고, 그 값을 어느 필드에 넣을지 떠올려 보자. 마지막에는 영어 지문만 보고 전체 풀이를 작성한다.

### 훈련 1. 첫 두 명령 떠올리기

> A GatewayClass named nginx is installed in the cluster.  
> Maintain the existing TLS and routing rules from the Ingress named web.

새 리소스를 작성하기 전에 어떤 두 명령을 입력할까? 각각의 출력에서 가져갈 값도 말해 보자.

#### 정답 및 해설

```bash
kubectl get gatewayclass
k get ingress web -o yaml
```

첫 출력에서는 GatewayClass 이름 `nginx`를 찾는다. 두 번째 출력에서는 Secret 이름과 경로별 Service 이름·포트를 찾는다. 지문에 지정된 새 호스트는 기존 Ingress와 다를 수 있다.

### 훈련 2. 새 주소와 기존 인증서 조합하기

기존 Ingress의 호스트는 `old.shop.local`이고 `secretName`은 `shop-cert`다. 새 Gateway는 `new.shop.local`에서 HTTPS 요청을 받으며 기존 인증서를 재사용한다. 빈칸 세 곳을 채워 보자.

```yaml
listeners:
  - name: https
    protocol: HTTPS
    port: ___
    hostname: ___
    tls:
      mode: Terminate
      certificateRefs:
        - kind: Secret
          group: ""
          name: ___
```

#### 정답 및 해설

```yaml
listeners:
  - name: https
    protocol: HTTPS
    port: 443
    hostname: new.shop.local
    tls:
      mode: Terminate
      certificateRefs:
        - kind: Secret
          group: ""
          name: shop-cert
```

호스트는 지문이 지정한 새 주소로 바꾼다. 인증서 참조는 기존 `secretName`에서 가져온다. 두 값을 모두 기존 Ingress에서 복사하면 새 주소 요청이 리스너와 맞지 않는다.

### 훈련 3. Ingress 경로를 HTTPRoute 규칙으로 바꾸기

기존 Ingress의 일부다. 이 요청을 같은 서비스로 보내도록 HTTPRoute의 `rules` 부분만 작성해 보자.

```yaml
paths:
  - path: /orders
    pathType: Prefix
    backend:
      service:
        name: order-api
        port:
          number: 8080
```

#### 정답 및 해설

```yaml
rules:
  - matches:
      - path:
          type: PathPrefix
          value: /orders
    backendRefs:
      - name: order-api
        port: 8080
```

`Prefix`는 `PathPrefix`로, `path` 값은 `value`로 옮긴다. `service.port.number`에 있던 숫자는 `backendRefs` 안의 `port`에 바로 적는다.

### 훈련 4. 참조 방향이 뒤집힌 설정 고치기

Gateway는 `shop-gateway`, Service는 `shop:8080`이다. 아래 HTTPRoute에서 두 이름을 잘못 넣었다. 어느 칸을 어떻게 바꿔야 할까?

```yaml
spec:
  parentRefs:
    - name: shop
  rules:
    - backendRefs:
        - name: shop-gateway
          port: 8080
```

#### 정답 및 해설

```yaml
spec:
  parentRefs:
    - name: shop-gateway
  rules:
    - backendRefs:
        - name: shop
          port: 8080
```

먼저 규칙을 붙일 Gateway를 `parentRefs`에 넣는다. 그다음 실제 요청을 처리할 Service와 포트를 `backendRefs`에 넣는다.

### 훈련 5. 지문만 보고 풀기

> You must connection to the correct host.  
> Failure to do so may result in a zero score.

```text
[candidate@base] $ ssh cka0001
```

**TASK**

> Migrate an existing web application from Ingress to Gateway API.  
> We must maintain HTTP success.
>
> A **GatewayClass** named **nginx** is installed in the cluster.
>
> First, create a **Gateway** named **web-gateway** with hostname **gateway.web.k8s.local** that maintains the existing TLS and listener configuration from the existing Ingress resource named **web**.
>
> Next, create an **HTTPRoute** named **web-route** with hostname **gateway.web.k8s.local** that maintains the existing routing rules from the current Ingress resource named **web**.
>
> You can test your Gateway API configuration with the following command:

```text
[candidate@cka0001]$ curl -k https://gateway.web.k8s.local
```

> Finally, delete the existing Ingress resource named **web**.

#### 정답 및 해설

```bash
ssh cka0001
```

**① GatewayClass와 ② 기존 Ingress 조회**

```bash
kubectl get gatewayclass
k get ingress web -o yaml
```

아래는 강의 예시처럼 `web-cert`와 `/ → web:80`을 확인한 경우의 답이다.

**③ Gateway 생성**

```bash
k apply -f - <<EOF
apiVersion: gateway.networking.k8s.io/v1
kind: Gateway
metadata:
  name: web-gateway
spec:
  gatewayClassName: nginx
  listeners:
    - name: https
      protocol: HTTPS
      port: 443
      hostname: gateway.web.k8s.local
      tls:
        mode: Terminate
        certificateRefs:
          - kind: Secret
            group: ""
            name: web-cert
EOF
```

**④ HTTPRoute 생성**

```bash
k apply -f - <<EOF
apiVersion: gateway.networking.k8s.io/v1
kind: HTTPRoute
metadata:
  name: web-route
spec:
  parentRefs:
    - name: web-gateway
  hostnames:
    - "gateway.web.k8s.local"
  rules:
    - matches:
        - path:
            type: PathPrefix
            value: /
      backendRefs:
        - name: web
          port: 80
EOF
```

**⑤ 새 주소 응답 확인**

```bash
k get svc -A
curl -k https://gateway.web.k8s.local
```

위 두 번째 명령은 문제지의 기본 HTTPS 주소를 사용한다. 강의 실습처럼 NodePort로 접속한다면 `443:30682/TCP`에서 읽은 포트를 붙여 `curl -k https://gateway.web.k8s.local:30682`로 확인한다. 기존 응답은 `curl -k https://ingress.web.k8s.local`로 비교할 수 있다.

**⑥ 새 주소가 정상 응답하면 기존 Ingress 삭제**

```bash
k delete ingress web
```

정답의 핵심은 **호스트만 새 주소로 바꾸고 기존 인증서와 경로별 목적지를 유지하는 것**이다. 마지막에 삭제할 리소스의 종류까지 지문과 대조한다.

## Part 9. 최종 복습

> #### 지문에서 YAML로
>
> - **TLS and listener** · Gateway에 HTTPS 리스너와 기존 인증서 이름을 적는다.
> - **Routing rules** · HTTPRoute에 기존 경로와 Service를 적고 `parentRefs`로 Gateway에 연결한다.
> - **Finally** · 새 주소가 정상 응답하면 기존 Ingress만 삭제한다.

- [ ] GatewayClass `nginx`와 기존 Ingress `web`을 조회했다.
- [ ] `web-gateway`의 HTTPS 443 리스너가 `web-cert`를 사용한다.
- [ ] `web-route`의 `parentRefs`가 `web-gateway`를 가리킨다.
- [ ] 두 리소스의 호스트가 모두 `gateway.web.k8s.local`이다.
- [ ] `PathPrefix` 경로 `/`의 목적지가 Service `web:80`이다.
- [ ] 새 주소의 정상 응답을 확인한 뒤 Ingress `web`만 삭제했다.

**한 문장 복습** · Gateway가 기존 인증서로 새 주소의 HTTPS 요청을 받고, HTTPRoute가 기존 Service로 요청을 보내면, 정상 응답을 확인한 뒤 이전 Ingress를 삭제한다.
