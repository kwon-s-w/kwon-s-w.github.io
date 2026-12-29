---
title: "[CKA]ConfigMap"
description: "configmap 문제해설"
pubDate: "2026-12-28"
slug: "cka-configmap"
topic: "cloud-native/kubernetes/cka"
category: "CKA"
tags: []
draft: false
---

# CKA 실전 2-1 | ConfigMap으로 NGINX에 TLS 1.2 허용하기

`nginx-static`과 `nginx-config` 중 어느 쪽을 편집해야 할까? 설정을 고친 뒤에는 어느 쪽을 재시작해야 할까?

두 이름을 구분하는 가장 빠른 방법은 지문에서 **동사와 그 대상**을 함께 읽는 것이다. 이번 문제에서는 `Update` 뒤에 오는 이름부터 찾아보자.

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

[처음부터 혼자 풀기](#훈련-5-지문만-보고-풀기) · [정답과 해설](#정답과-해설)

## Part 1. 문제 분석

### 문제 원문

**Quick Reference** · [Deployment](https://kubernetes.io/docs/concepts/workloads/controllers/deployment/) · [ConfigMap](https://kubernetes.io/docs/concepts/configuration/configmap/) · [Secret](https://kubernetes.io/docs/concepts/configuration/secret/)

> You must connection to the correct host.  
> Failure to do so may result in a zero score.

```text
[candidate@base] $ ssh cka0001
```

**TASK**

> There is an existing deployment called **nginx-static** in the **nginx-static namespace**. The deployment contains a ConfigMap named **nginx-config** that supports **TLSv1.3**
>
> Update the **nginx-config ConfigMap** to **allow TLSv1.2** connections.  
> Re-create, restart, or scale resources as necessary.
>
> By Using command to test the changes:

```text
[candidate@cka0001]$ curl -k --tls-max 1.2 https://web.k8s.local:30007
```

### 지문에서 찾을 세 가지

첫 문장에 `nginx-static`이 두 번 등장한다. 한 번은 애플리케이션을 관리하는 Deployment의 이름이고, 다른 한 번은 리소스를 찾을 범위인 네임스페이스다. 실제로 수정할 대상은 `Update`로 시작하는 문장에 나온다.

| 영어 단서 | 풀이에 필요한 판단 |
|---|---|
| `in the nginx-static namespace` | 작업 범위는 `nginx-static`이다. |
| `Update the nginx-config ConfigMap` | 기존 `nginx-config`의 내용을 고친다. |
| `allow TLSv1.2 connections` | 기존 TLS 1.3을 유지하면서 1.2도 받도록 한다. |

`as necessary`는 필요한 조치를 선택하라는 뜻이다. 설정을 저장한 뒤 새 파드가 그 설정을 읽게 하면 된다. 복제본 수까지 바꾸라는 요구는 없다.

**완료 기준**은 지정된 ConfigMap에 두 버전이 남아 있고, 변경 사항을 반영한 웹 서버가 지문에 주어진 요청에 응답하는 것이다.

## Part 2. 핵심 개념

### 설정을 고치는 곳과 읽는 곳

NGINX는 이 문제에서 HTTPS 요청을 받는 웹 서버다. NGINX가 사용할 설정을 바꾸려면 세 가지 역할을 구분해야 한다.

- **ConfigMap**은 프로그램이 읽을 설정을 저장한다. 여기서는 `nginx-config`에 NGINX 설정이 들어 있다.
- **파드(Pod)** 는 컨테이너를 실행하는 단위다. 웹 서버인 NGINX가 이 안에서 실행된다.
- **Deployment**는 필요한 수만큼 파드를 유지하고 교체를 관리한다. 이 문제의 Deployment 이름은 `nginx-static`이다.

**설정 파일을 저장한 뒤 새 파드가 읽기까지**

```mermaid
flowchart LR
    A["설정 저장"]:::cfg --> B["파드 교체 요청"]:::op
    B --> C["새 설정 반영"]:::ok
    classDef op fill:#e0edff,stroke:#3674ce,color:#103e82,stroke-width:1.5px
    classDef cfg fill:#eee9ff,stroke:#8761d6,color:#4a2686,stroke-width:1.5px
    classDef ok fill:#dcf8ee,stroke:#149174,color:#075b49,stroke-width:1.5px
```

`nginx-static` 네임스페이스에서 `nginx-config`를 저장한 뒤, `rollout restart`로 `nginx-static` Deployment에 파드 교체를 요청한다.

### 저장했는데 왜 다시 시작할까?

`configmap/nginx-config edited`라는 메시지는 쿠버네티스가 바뀐 설정을 저장했다는 뜻이다. 이때 기존 파드가 자동으로 교체되지는 않는다. 실행 중인 NGINX는 여전히 이전 설정을 사용할 수 있다.

그래서 이 풀이에서는 Deployment에 파드 교체를 요청한다. **새 파드에서 시작한 NGINX가 바뀐 설정을 읽는다.** 이렇게 파드를 새로 교체하는 과정을 롤아웃이라고 한다. [ConfigMap의 동작](https://kubernetes.io/docs/concepts/configuration/configmap/) · [Deployment의 롤아웃 조건](https://kubernetes.io/docs/concepts/workloads/controllers/deployment/)

## Part 3. 명령어와 YAML 읽기

### 두 명령을 나란히 읽어 보기

```bash
kubectl edit cm nginx-config -n nginx-static
kubectl rollout restart deployment/nginx-static -n nginx-static
```

두 줄의 끝은 같다. 같은 네임스페이스에서 작업하기 때문이다. 앞부분은 하는 일과 대상에 맞게 달라진다.

| 구성 요소 | 뜻 |
|---|---|
| `kubectl` | 쿠버네티스에 명령을 보내는 도구 |
| `edit` | 기존 리소스를 편집기로 열고 변경 사항을 저장 |
| `cm nginx-config` | `nginx-config`라는 ConfigMap 지정. `cm`은 `configmap`의 약자 |
| `rollout restart` | 관리 중인 파드의 교체를 시작 |
| `deployment/nginx-static` | 재시작할 대상 한 개를 `종류/이름` 형식으로 지정 |
| `-n nginx-static` | 네임스페이스 지정. 생략하면 현재 접속 설정의 기본 범위를 사용 |

두 번째 명령은 “`nginx-static` 네임스페이스에서 `nginx-static`이라는 Deployment의 파드를 교체한다”라고 읽으면 된다. 같은 이름이 두 번 들어가도 각각의 자리가 다르다.

### 편집기에서 찾을 한 줄

TLS는 클라이언트와 서버가 통신을 암호화하는 데 쓰는 프로토콜이다. NGINX가 허용할 TLS 버전은 `ssl_protocols` 뒤에 적는다.

아래는 ConfigMap의 일부를 보여 주는 예시다. 원문에는 설정 파일명이 없다. 실습에서는 `default.conf`라는 이름을 찾기보다 **`ssl_protocols`를 검색**하는 편이 빠르다.

```yaml
metadata:
  name: nginx-config
  namespace: nginx-static
data:
  default.conf: |
    server {
        ssl_protocols TLSv1.3;
    }
```

`metadata`에서 이름과 네임스페이스를 확인한다. `data`에서 `|` 아래로 들여쓴 여러 줄은 설정 파일의 내용이다. 이 안에서는 NGINX 문법을 사용한다. 버전은 공백으로 구분하고 마지막 세미콜론은 유지한다.

> #### TLSv1.3을 남기고 TLSv1.2 추가하기
>
> | 구분 | NGINX 설정 |
> | --- | --- |
> | 변경 전 | `ssl_protocols` `TLSv1.3;` |
> | 변경 후 | `ssl_protocols` **`TLSv1.2`** `TLSv1.3;` |

`allow TLSv1.2`를 보고 1.3을 1.2로 바꾸기만 하면 기존 1.3 전용 클라이언트가 접속할 수 없게 된다. 문제에서 1.3을 끄라고 하지 않았으므로 **같은 줄에 1.2를 추가**한다.

## Part 4. 문제 해결 전략

### 터미널을 열기 전에 말로 풀어 보기

> “기존 설정을 열어 허용 버전 한 줄을 고친다. 저장에 성공하면 그 설정을 사용하는 파드를 교체한다.”

이 문장을 떠올렸다면 명령어도 두 개로 좁혀진다. 기존 설정은 `edit`로 열고, 파드는 `rollout restart`로 교체한다.

### 편집할 수 있는지만 확인하기

`immutable`은 ConfigMap의 데이터 변경을 잠그는 옵션이다. 문제에 잠금 여부가 적혀 있지 않으므로 편집기 안에서 `data`와 같은 깊이에 `immutable: true`가 있는지 확인한다.

> #### ConfigMap을 직접 수정할 수 있을까?
>
> - **`immutable` 없음 또는 `false`** 기존 ConfigMap에서 `ssl_protocols` 줄을 편집하고 저장한다.
> - **`immutable: true`** 원본을 먼저 보관한 뒤, 설정을 수정해 같은 이름으로 다시 생성한다.

`immutable`이 없거나 `false`이면 기존 줄을 편집하고 저장한다. 잠금이 확인됐을 때만 [같은 이름으로 재생성하는 절차](#잠긴-configmap-재생성)를 사용한다.

## Part 5. 공식 문서 탐색

시험용 브라우저에서 문제의 **Quick Reference**나 [Kubernetes 문서](https://kubernetes.io/docs/)의 자체 검색을 사용한다. 외부 검색 결과는 열지 않는다. [Linux Foundation 허용 자료 안내](https://docs.linuxfoundation.org/tc-docs/certification/certification-resources-allowed)

| 막힌 곳 | 검색어 | 확인할 내용 |
|---|---|---|
| 기존 설정 열기 | `kubectl edit` | [Examples](https://kubernetes.io/docs/reference/kubectl/generated/kubectl_edit/)에서 리소스 종류와 이름의 순서 |
| 파드 교체하기 | `kubectl rollout restart` | [Examples](https://kubernetes.io/docs/reference/kubectl/generated/kubectl_rollout/kubectl_rollout_restart/)에서 Deployment 한 개를 지정하는 예시 |
| 설정이 잠겨 있을 때 | `ConfigMap immutable` | [Immutable ConfigMaps](https://kubernetes.io/docs/concepts/configuration/configmap/)에서 변경이 금지되는 필드 |

**문서 적용 연습** · 문서의 예시는 `kubectl rollout restart deployment/nginx`다. 슬래시 뒤에 지문의 어떤 이름이 들어갈까? 네임스페이스까지 붙인 뒤 6부의 3단계와 비교해 보자.

> **학습 참고** · 2026년 12월 28일 확인 기준으로 [CKA 시험 환경](https://docs.linuxfoundation.org/tc-docs/certification/faq-cka-ckad-cks)은 v1.37, [Kubernetes 최신 릴리스](https://kubernetes.io/releases/)는 v1.38.0이다. 이 문제는 [CKA 커리큘럼](https://github.com/cncf/curriculum/blob/main/cka/README.md)의 Workloads & Scheduling 영역과 관련 있다. [NGINX 설정 문법](https://nginx.org/en/docs/http/ngx_http_ssl_module.html)은 시험 전에 익혀 둔다.

## Part 6. 실전 풀이

```text
지정 호스트에 접속
        ↓
ConfigMap에서 한 줄 수정
        ↓
Deployment의 파드 교체
        ↓
지문에 주어진 명령으로 확인
```

### 1단계. 지정 호스트에 접속한다

```bash
ssh cka0001
```

터미널 표시가 `candidate@base`에서 `candidate@cka0001`로 바뀌었는지 확인한다. 지문 속 `$` 기호는 입력하지 않는다.

### 2단계. ConfigMap을 열고 한 줄을 고친다

```bash
kubectl edit cm nginx-config -n nginx-static
```

이름과 네임스페이스가 맞는지 확인한다. **`immutable: true`가 보이면 저장하지 말고 [재생성 절차](#잠긴-configmap-재생성)를 따른다.** 편집 가능하다면 `ssl_protocols`를 찾아 기존 줄을 수정한다.

```diff
- ssl_protocols TLSv1.3;
+ ssl_protocols TLSv1.2 TLSv1.3;
```

`-`와 `+`는 변경 전후 표시다. 실제로는 기존 `TLSv1.3` 앞에 `TLSv1.2`와 공백 하나만 넣는다. 같은 지시어를 한 줄 더 추가하지 않는다.

**vi 편집기라면** 다음 순서로 저장한다.

1. `/ssl_protocols`를 입력하고 Enter를 누른다.
2. 커서를 `TLSv1.3`의 첫 글자로 옮기고 `i`를 누른다.
3. `TLSv1.2`와 공백 하나를 입력한다.
4. Esc를 누르고 `:wq`를 입력한 뒤 Enter를 누른다.

`configmap/nginx-config edited`와 같은 메시지가 나오면 저장에 성공한 것이다.

### 3단계. Deployment의 파드를 교체한다

```bash
kubectl rollout restart deployment/nginx-static -n nginx-static
```

`restarted`는 교체가 시작됐다는 뜻이다. 새 파드가 준비된 뒤 다음 단계로 넘어간다.

> **선택 사항** · 교체가 끝났는지 터미널에서 확인하고 싶을 때만 [배포 완료 확인](#배포-완료-확인)을 참고한다.

### 4단계. 지문에 주어진 명령으로 확인한다

```bash
curl -k --tls-max 1.2 https://web.k8s.local:30007
```

`-k`는 실습 서버의 인증서 검증을 생략한다. `--tls-max 1.2`는 사용할 TLS 버전의 상한을 1.2로 정한다. 서버에서 1.2와 1.3만 허용했다면 양쪽이 함께 쓸 수 있는 버전은 1.2다. 웹 서버의 응답이 오는지 확인하면 된다. [curl 옵션 설명](https://curl.se/docs/manpage.html)

## Part 7. 능동적 복습

다음 질문에 한 문장씩 답해 보자.

1. 지문에 Deployment가 먼저 나오는데 왜 ConfigMap부터 편집할까?
2. TLS 1.2만 남기면 기존 사용자에게 어떤 영향이 있을까?
3. `configmap/nginx-config edited`가 떴는데도 새 파드를 띄우는 이유는 무엇일까?

[능동적 복습 해설 보기](#능동적-복습-해설)

## Part 8. 실전 훈련

**처음에는 1번부터, 복습할 때는 5번부터** 시작한다. 5번에서 손이 멈춘다면 명령어를 통째로 다시 읽기 전에 어느 단계가 생각나지 않는지 표시한다. 그 단계만 연습한 뒤 다시 풀어 본다.

### 훈련 1. 이름을 보고 역할 떠올리기

> an existing deployment called **nginx-static** in the **nginx-static namespace**  
> Update the **nginx-config ConfigMap**

같은 단어가 두 번 나온다. 아래 세 자리에 들어갈 이름을 지문에서 찾아 적어 보자.

```text
작업 범위      -n ____________
수정 대상      cm ____________
재시작 대상    deployment/____________
```

[훈련 1 해설](#훈련-1-해설)

### 훈련 2. 동사를 보고 명령 만들기

> Update the nginx-config ConfigMap

작업 범위는 `nginx-static`이다. 기존 설정을 열기 위해 어떤 명령을 써야 할까? 빈칸을 채운 뒤 한 줄 전체를 직접 써 보자.

```text
kubectl ____ ____ nginx-config ____ nginx-static
```

[훈련 2 해설](#훈련-2-해설)

### 훈련 3. 바꿀 값과 남길 값 구분하기

> allow TLSv1.2 connections

편집기에 다음 두 줄이 보인다. **수정한 뒤의 한 줄만** 써 보자.

```text
server_name web.k8s.local;
ssl_protocols TLSv1.3;
```

[훈련 3 해설](#훈련-3-해설)

### 훈련 4. 저장한 다음 행동 떠올리기

터미널에 다음 메시지가 나왔다.

```text
configmap/nginx-config edited
```

지문에는 `Re-create, restart, or scale resources as necessary.`라고 적혀 있다. 이 풀이에서 다음에 실행할 명령 한 줄을 힌트 없이 써 보자.

[훈련 4 해설](#훈련-4-해설)

### 훈련 5. 지문만 보고 풀기

`base`에서 `cka0001`로 접속하는 상황이다. 기존 설정은 편집 가능하다고 가정한다.

> There is an existing deployment called nginx-static in the nginx-static namespace. The deployment contains a ConfigMap named nginx-config that supports TLSv1.3
>
> Update the nginx-config ConfigMap to allow TLSv1.2 connections.  
> Re-create, restart, or scale resources as necessary.

메모장에 **터미널에서 입력할 명령과 편집기에서 바꿀 내용**을 실행 순서대로 써 보자. 마지막 확인 명령은 지문에 제공되므로 외워서 쓸 필요가 없다.

[훈련 5 해설과 틀린 부분 찾기](#훈련-5-해설)

---

## 알아두면 좋은 내용

### 배포 완료 확인

```bash
kubectl rollout status deployment/nginx-static -n nginx-static
```

`restart`는 교체를 시작하고 `status`는 진행 상태를 지켜본다. `successfully rolled out`이 보이면 교체가 끝난 것이다. 문제에서 별도로 요구하는 명령은 아니다. [kubectl rollout status](https://kubernetes.io/docs/reference/kubectl/generated/kubectl_rollout/kubectl_rollout_status/)

### 잠긴 ConfigMap 재생성

**`immutable: true`인 경우에만** 읽으면 된다. 이미 잠긴 ConfigMap의 데이터는 바꿀 수 없고 잠금을 해제할 수도 없다. 이 실습에서는 재생성이 허용되므로 원본을 보관하고 수정본을 같은 이름으로 만든다. [불변 ConfigMap의 제약](https://kubernetes.io/docs/concepts/configuration/configmap/)

vi라면 `:q!`로 편집기를 닫는다. 기존 파일을 덮어쓰지 않도록 아래 파일명이 사용되지 않은 작업 경로에서 진행한다.

```bash
kubectl get cm nginx-config -n nginx-static -o yaml > original.yaml
cp original.yaml next.yaml
vi next.yaml
```

`-o yaml`은 설정을 YAML로 출력하고 `>`는 출력 결과를 파일로 저장한다. `cp`로 만든 복사본 `next.yaml`에서 다음을 확인한다.

1. `metadata` 아래의 서버 생성 항목인 `uid`, `resourceVersion`, `creationTimestamp`, `managedFields`가 있으면 제거한다.
2. 이름, 네임스페이스, `immutable: true`와 다른 설정은 보존한다.
3. `ssl_protocols` 한 줄을 수정하고 저장한다.

파일을 지정하는 `-f`와 실제 생성 없이 미리 확인하는 `--dry-run=client`를 사용한다.

```bash
kubectl create --dry-run=client -f next.yaml -o yaml
```

이름과 나머지 설정이 보존됐는지 원본과 비교한다. 오류가 있으면 삭제하지 않는다. 준비가 끝나면 아래 명령을 한 줄씩 실행한다.

```bash
kubectl delete cm nginx-config -n nginx-static
kubectl create -f next.yaml -n nginx-static
```

두 명령 사이에는 ConfigMap이 잠시 없어진다. 생성에 실패하면 파드 교체를 보류하고 원본을 바탕으로 복구한다. `created`가 나오면 [실전 풀이 3단계](#3단계-deployment의-파드를-교체한다)로 돌아간다.

---

## 정답과 해설

### 능동적 복습 해설

1. 지문에서 수정하라고 지정한 설정은 `nginx-config`에 들어 있다. Deployment는 이 설정을 사용하는 파드를 관리한다.
2. 1.3만 사용하는 클라이언트가 연결할 수 없게 된다. 기존 지원을 유지하면서 1.2를 추가한다.
3. `edited`는 설정이 저장됐다는 뜻이다. 새 파드에서 NGINX가 시작하면 변경된 설정을 읽는다.

### 훈련 1 해설

```text
작업 범위      -n nginx-static
수정 대상      cm nginx-config
재시작 대상    deployment/nginx-static
```

헷갈릴 때는 이름 옆에 있는 `namespace`, `ConfigMap`, `deployment`를 먼저 읽는다. `-n` 뒤의 값은 작업 범위이므로 두 명령 모두 같다.

### 훈련 2 해설

```bash
kubectl edit cm nginx-config -n nginx-static
```

`Update`를 보고 기존 설정을 여는 `edit`를 선택한다. `cm` 대신 `configmap`을 써도 맞다. `-n`을 빠뜨렸다면 지문에서 `namespace`를 다시 찾는다.

### 훈련 3 해설

```text
ssl_protocols TLSv1.2 TLSv1.3;
```

`server_name`은 그대로 두고 허용 버전 목록을 고친다. `TLSv1.2`를 추가한 뒤 기존 `TLSv1.3`과 세미콜론이 남아 있는지 본다.

### 훈련 4 해설

```bash
kubectl rollout restart deployment/nginx-static -n nginx-static
```

이미 설정을 저장했으므로 다음 대상은 파드를 관리하는 Deployment다. `deployment nginx-static`처럼 종류와 이름을 공백으로 구분해도 된다. `nginx-config`를 썼다면 1번으로 돌아가 두 리소스의 역할을 구분해 보자.

### 훈련 5 해설

**터미널에서** 지정된 호스트에 접속한 뒤 ConfigMap을 연다.

```bash
ssh cka0001
kubectl edit cm nginx-config -n nginx-static
```

**편집기에서** 다음 내용으로 기존 줄을 고치고 저장한다.

```text
ssl_protocols TLSv1.2 TLSv1.3;
```

**다시 터미널에서** 파드 교체를 요청한다.

```bash
kubectl rollout restart deployment/nginx-static -n nginx-static
```

새 파드가 준비되면 지문에 있는 확인 명령을 실행한다.

| 막힌 지점 | 다시 할 연습 |
|---|---|
| 리소스 이름을 어디에 써야 할지 몰랐다 | [1번](#훈련-1-이름을-보고-역할-떠올리기)에서 이름과 역할을 연결한다. |
| 대상은 알았지만 편집 명령을 못 썼다 | [2번](#훈련-2-동사를-보고-명령-만들기)에서 동작과 범위를 채운다. |
| TLS 1.3을 지웠다 | [3번](#훈련-3-바꿀-값과-남길-값-구분하기)에서 `allow`의 뜻을 떠올린다. |
| 저장 후 다음 명령이 생각나지 않았다 | [4번](#훈련-4-저장한-다음-행동-떠올리기)에서 파드 교체를 연습한다. |

[지문만 보고 다시 풀기](#훈련-5-지문만-보고-풀기)

## Part 9. 최종 복습

- [ ] `cka0001`에 접속하고 `-n nginx-static`으로 작업 범위를 지정했는가?
- [ ] `edit`의 대상은 `cm nginx-config`인가?
- [ ] `ssl_protocols TLSv1.2 TLSv1.3;`에 두 버전이 모두 남아 있는가?
- [ ] `rollout restart`의 대상은 `deployment/nginx-static`인가?
- [ ] 새 파드가 준비된 후 지문에 주어진 명령으로 연결을 확인했는가?

**한 문장으로 기억하기** · 설정은 ConfigMap에서 고치고, 그 설정을 읽을 파드는 Deployment로 교체한다.

