---
title: "[CKA] CRD"
description: "kubectl get과 explain으로 cert-manager의 CRD 목록과 Certificate의 subject 필드 설명을 각각 저장합니다."
pubDate: "2027-01-02"
slug: "cka-crd"
topic: "cloud-native/kubernetes/cka"
category: "CKA"
tags: []
draft: false
---

# CKA 실전 6-2 | cert-manager CRD 목록과 Certificate 필드 설명을 파일로 저장하기

`~/resources.yaml`에 결과를 저장하라는 지문을 읽으면 `-o yaml`부터 떠올리기 쉽다. 그런데 이번 문제에서는 그 옵션을 붙이면 감점될 수 있다.

**파일 이름은 `>` 뒤에 적고, 출력 형식은 지문의 조건을 따른다.** 첫 번째 파일은 `kubectl get`의 기본 표에서 필요한 줄만 골라 저장한다. 두 번째 파일은 `kubectl explain`으로 필드 설명을 저장한다.

**목차**

1. [문제 분석](#part-1-문제-분석)
2. [핵심 개념](#part-2-핵심-개념)
3. [명령어와 출력 읽기](#part-3-명령어와-출력-읽기)
4. [문제 해결 전략](#part-4-문제-해결-전략)
5. [공식 문서 탐색](#part-5-공식-문서-탐색)
6. [실전 풀이](#part-6-실전-풀이)
7. [능동적 복습](#part-7-능동적-복습)
8. [실전 훈련](#part-8-실전-훈련)
9. [최종 복습](#part-9-최종-복습)

[지문만 보고 혼자 풀기](#훈련-5-지문만-보고-풀기)

## Part 1. 문제 분석

### 문제 원문

**Quick Reference** · [Kubectl](https://kubernetes.io/docs/reference/kubectl/) · [CRDs](https://kubernetes.io/docs/concepts/extend-kubernetes/api-extension/custom-resources/)

> You must connection to the correct host.  
> Failure to do so may result in a zero score.

```text
[candidate@base] $ ssh cka0001
```

**TASK**

> Verify the **cert-manager** application which has been deployed in the cluster.
>
> Create a list of all cert-manager **Custom Resource Definitions (CRDs)** and save it to `~/resources.yaml`.
>
> Make sure **kubectl's default output format** and use kubectl to list CRDs.
>
> **Do not set an output format**  
> Failure to do so sill result in a reduced score.
>
> Using kubectl, **extract the documentation for the subject.**
>
> specification field of the **Certificate** Custom Resource and save it to `~/subject.yaml`.
>
> You may use any output format that kubectl supports.

### 두 파일에 무엇을 담아야 할까?

지문 첫 문장의 `has been deployed`는 cert-manager가 이미 설치되어 있다는 뜻이다. 지정된 호스트에서 기존 클러스터를 조회해 파일 두 개를 남기면 된다.

| 구분 | 첫 번째 파일 | 두 번째 파일 |
| --- | --- | --- |
| 지문의 동작 | `Create a list` | `extract the documentation` |
| 대상 | cert-manager의 모든 CRD | Certificate의 `spec.subject` 필드 |
| 명령 | `kubectl get crds` | `kubectl explain certificate.spec.subject` |
| 출력 조건 | 기본 형식 유지 | 지원되는 형식 중 선택 가능 |
| 저장 경로 | **`~/resources.yaml`** | **`~/subject.yaml`** |

> #### 지문에서 표시해 둘 세 단어
>
> - **`all`** · 인증서 관련 정의 한 개만 고르면 나머지 cert-manager CRD를 놓친다.
> - **`default`** · 첫 번째 명령에서 `-o yaml`, `-o name` 같은 출력 옵션을 생략한다.
> - **`documentation`** · 특정 인증서에 입력된 값 대신 그 필드의 설명을 가져온다.

**첫 번째 파일명은 복수형 `resources.yaml`이다.** `resource.yaml`로 저장하면 지문에서 요구한 경로와 달라진다.

## Part 2. 핵심 개념

### CRD와 Certificate는 어떤 관계일까?

**CRD(CustomResourceDefinition)**는 Kubernetes API에 새로운 리소스 종류를 등록하는 정의다. cert-manager는 인증서를 관리할 수 있도록 `Certificate` 같은 리소스 종류를 등록한다.

그 정의를 바탕으로 사용자가 실제로 만든 객체를 **사용자 정의 리소스(Custom Resource, CR)**라고 한다. 예를 들어 `example-tls`라는 이름의 Certificate를 만들었다고 하자.

```mermaid
flowchart LR
    accTitle: Certificate를 정의하는 CRD와 그 정의를 사용해 만든 인증서 객체의 관계
    D["CRD
Certificate 정의"]:::cfg -->|생성 예시| C["Certificate
example-tls"]:::op
    classDef cfg fill:#eee9ff,stroke:#8761d6,color:#4a2686,stroke-width:1.5px
    classDef op fill:#e0edff,stroke:#3674ce,color:#103e82,stroke-width:1.5px
```

| 궁금한 내용 | 사용할 명령 |
| --- | --- |
| 클러스터에 어떤 리소스 종류가 추가됐을까? | `kubectl get crds` |
| 현재 네임스페이스에 어떤 Certificate 객체가 있을까? | `kubectl get certificates` |
| Certificate의 `subject`에는 어떤 내용을 적을 수 있을까? | `kubectl explain certificate.spec.subject` |

이번 문제는 표의 **첫 번째와 세 번째 질문**에 해당한다. 실제로 만들어진 인증서가 한 개도 없더라도 Certificate의 정의와 필드 설명이 등록되어 있으면 두 작업을 수행할 수 있다.

### specification field를 보고 어떻게 spec.subject를 떠올릴까?

`subject`는 인증서에 들어갈 주체 정보를 담는 필드다. 조직명이나 국가 같은 정보를 설정할 수 있다. 아래는 [cert-manager의 Certificate 예시](https://cert-manager.io/docs/usage/certificate/)를 참고해 위치만 보여 주는 발췌본이다.

```yaml
apiVersion: cert-manager.io/v1
kind: Certificate
metadata:
  name: example-tls
spec:
  subject:
    organizations:
      - example-company
```

이 예시에서 `example-company`는 사용자가 입력한 조직명이다. 지문은 `subject`에 어떤 속성을 지정할 수 있는지 설명하는 문서를 요구한다.

> #### 영어 지문을 필드 경로로 바꾸기
>
> | 지문의 표현 | 명령에 넣을 부분 |
> | --- | --- |
> | `Certificate Custom Resource` | `certificate` |
> | `specification` | `spec` |
> | `subject` | `subject` |
> | **점으로 이어 쓴 경로** | **`certificate.spec.subject`** |

`organizations`는 `subject` 아래의 여러 속성 중 하나다. 이번에는 `subject` 전체의 설명이 필요하므로 경로를 `subject`에서 끝낸다.

## Part 3. 명령어와 출력 읽기

### 첫 번째 명령을 왼쪽부터 읽기

```bash
kubectl get crds | grep cert-manager.io > ~/resources.yaml
```

| 구성 요소 | 역할 |
| --- | --- |
| `kubectl get crds` | 클러스터에 등록된 CRD 목록을 기본 표 형식으로 출력한다. |
| `\|` | 왼쪽 명령의 출력을 오른쪽 명령에 입력으로 전달한다. |
| `grep cert-manager.io` | cert-manager 관련 이름이 들어 있는 줄을 남긴다. |
| `>` | 앞에서 나온 표준 출력을 파일에 저장한다. 기존 파일이 있으면 덮어쓴다. |
| `~/resources.yaml` | 현재 사용자의 홈 디렉터리에 저장할 첫 번째 파일이다. |

CRD는 클러스터 전체에 등록된다. cert-manager 파드가 `cert-manager` 네임스페이스에서 실행되더라도 CRD를 조회할 때 `-n cert-manager`는 필요 없다.

### 왜 grep으로 cert-manager.io를 찾을까?

강의에서 소개한 cert-manager CRD 여섯 개의 이름을 두 묶음으로 나눠 보자.

| API 그룹 | 해당 그룹의 CRD 이름 |
| --- | --- |
| `cert-manager.io` | `certificates.cert-manager.io` |
| `cert-manager.io` | `certificaterequests.cert-manager.io` |
| `cert-manager.io` | `issuers.cert-manager.io` |
| `cert-manager.io` | `clusterissuers.cert-manager.io` |
| `acme.cert-manager.io` | `challenges.acme.cert-manager.io` |
| `acme.cert-manager.io` | `orders.acme.cert-manager.io` |

두 그룹 모두 이름에 `cert-manager.io`가 들어 있다. 그래서 `grep cert-manager.io`로 한 번에 찾을 수 있다. `grep certificate`를 쓰면 `issuers`나 `orders` 같은 이름은 빠진다.

`grep`은 일치한 **줄 전체**를 남긴다. 따라서 이름 옆에 있던 생성 시각도 함께 저장된다. 표의 머리글에는 검색어가 없으므로 결과에서 빠진다.

### 두 번째 명령은 왜 explain을 사용할까?

```bash
kubectl explain certificate.spec.subject > ~/subject.yaml
```

`kubectl explain`은 클러스터의 API가 제공하는 리소스 구조와 필드 설명을 보여 준다. 첫 번째 명령처럼 전체 목록을 가져온 다음 `grep`으로 찾을 필요가 없다. 설명이 필요한 경로를 처음부터 지정할 수 있다.

| 입력한 경로 | 설명 범위 |
| --- | --- |
| `kubectl explain certificate` | Certificate 리소스 전체 |
| `kubectl explain certificate.spec` | Certificate에 지정할 수 있는 설정 목록 |
| **`kubectl explain certificate.spec.subject`** | **인증서 주체 정보와 그 하위 필드** |

두 번째 작업은 출력 형식을 자유롭게 선택할 수 있다. 기본 설명만으로 충분하므로 별도 출력 옵션을 추가하지 않는다.

## Part 4. 문제 해결 전략

### 파일 확장자를 보기 전에 출력 조건을 읽는다

```mermaid
flowchart TD
    accTitle: 목록은 get으로, 필드 문서는 explain으로 조회해 각각 다른 파일에 저장하는 과정
    Q["무엇을 저장할까?"]:::base --> A["CRD 목록"]:::cfg
    Q --> B["필드 설명"]:::op
    A --> C["kubectl get crds
기본 표 유지"]:::cfg
    C --> D["grep으로
관련 행 선택"]:::cfg
    B --> E["kubectl explain
필드 경로 지정"]:::op
    D --> F["~/resources.yaml"]:::ok
    E --> G["~/subject.yaml"]:::ok
    classDef base fill:#edf2f8,stroke:#718399,color:#24374e,stroke-width:1.5px
    classDef cfg fill:#eee9ff,stroke:#8761d6,color:#4a2686,stroke-width:1.5px
    classDef op fill:#e0edff,stroke:#3674ce,color:#103e82,stroke-width:1.5px
    classDef ok fill:#dcf8ee,stroke:#149174,color:#075b49,stroke-width:1.5px
```

다음 두 명령은 파일 이름이 같아도 파일에 들어가는 내용이 다르다.

**지문에 맞는 명령**

```bash
kubectl get crds | grep cert-manager.io > ~/resources.yaml
```

`kubectl`이 기본 표를 출력한다. `grep`이 관련 행을 선택하고 셸이 결과를 `resources.yaml`에 쓴다.

**감점될 수 있는 예시**

```text
kubectl get crds -o yaml | grep cert-manager.io > ~/resources.yaml
```

`-o yaml`을 추가하는 순간 출력이 리소스 전체의 YAML로 바뀐다. `grep`도 그 YAML 안에서 문자열이 들어 있는 줄을 뽑게 된다. 지문이 요구한 기본 표의 행을 보존할 수 없다.

> #### 시험에서 기억할 구분
>
> - **`-o`** · `kubectl`이 어떤 형식으로 출력할지 정한다.
> - **`grep`** · 이미 출력된 내용 중 어떤 줄을 남길지 정한다.
> - **`>`** · 최종 결과를 어느 파일에 쓸지 정한다.

## Part 5. 공식 문서 탐색

| 막힌 부분 | 공식 문서에서 찾을 영어 |
| --- | --- |
| CRD와 사용자 정의 리소스의 관계 | [Custom Resources](https://kubernetes.io/docs/concepts/extend-kubernetes/api-extension/custom-resources/)에서 `CustomResourceDefinition`을 찾는다. |
| `get`의 기본 출력 모양 | [kubectl get](https://kubernetes.io/docs/reference/kubectl/generated/kubectl_get/)에서 `Prints a table`을 찾는다. |
| 필드 경로를 지정하는 방법 | [kubectl explain](https://kubernetes.io/docs/reference/kubectl/generated/kubectl_explain/)에서 `pods.spec.containers`를 찾는다. |

**문서 적용 연습** · 공식 예시가 `kubectl explain pods.spec.containers`다. 이 구조를 Certificate의 `subject` 설명을 얻는 명령으로 바꿔 보자.

> **정답 및 해설** · `kubectl explain certificate.spec.subject`다. 리소스 이름을 `certificate`로 바꾸고 `spec` 아래에서 설명이 필요한 필드인 `subject`를 지정한다.

시험 중에 필드 이름이 기억나지 않으면 `kubectl explain certificate.spec`으로 한 단계 위의 설명을 먼저 읽어도 된다. 목록에서 `subject`를 확인한 뒤 경로 끝에 붙인다.

집에서 복습할 때는 [cert-manager 공식 문서의 CRD 목록](https://cert-manager.io/docs/installation/helm/)과 [Certificate API 설명](https://cert-manager.io/docs/reference/api-docs/)을 대조할 수 있다. 시험에서는 [Linux Foundation 허용 자료](https://docs.linuxfoundation.org/tc-docs/certification/certification-resources-allowed)에 따라 Kubernetes 문서와 문제에서 제공하는 Quick Reference를 사용한다.

2026년 12월 31일 확인 기준으로 [CKA 시험 환경](https://docs.linuxfoundation.org/tc-docs/certification/faq-cka-ckad-cks)은 Kubernetes v1.37, [Kubernetes 최신 릴리스](https://kubernetes.io/releases/)는 v1.38.0이다. 이 문제는 [CKA 커리큘럼](https://github.com/cncf/curriculum/blob/main/cka/README.md)의 Cluster Architecture, Installation & Configuration 영역 중 CRD 이해에 해당한다.

## Part 6. 실전 풀이

먼저 문제에 지정된 호스트로 접속한다.

```bash
ssh cka0001
```

두 파일은 **접속한 호스트에서 명령을 실행하는 사용자의 홈 디렉터리**에 저장한다. `~`가 그 위치를 가리킨다.

### 1단계. cert-manager CRD 목록을 resources.yaml에 저장

```bash
kubectl get crds | grep cert-manager.io > ~/resources.yaml
```

화면에 결과가 보이지 않는 것은 `>`로 출력을 파일에 보냈기 때문이다. `cat`으로 저장한 내용을 읽는다.

```bash
cat ~/resources.yaml
```

**출력 예시**

```text
certificaterequests.cert-manager.io     2026-12-01T09:00:00Z
certificates.cert-manager.io            2026-12-01T09:00:00Z
challenges.acme.cert-manager.io         2026-12-01T09:00:00Z
clusterissuers.cert-manager.io          2026-12-01T09:00:00Z
issuers.cert-manager.io                 2026-12-01T09:00:00Z
orders.acme.cert-manager.io             2026-12-01T09:00:00Z
```

위 예시의 생성 시각은 설명용이다. 실제로는 클러스터에 등록된 CRD의 이름과 생성 시각이 표시된다. 예시의 여섯 줄을 직접 입력할 필요가 없다.

- **목록 범위** · `certificates`뿐 아니라 `issuers`, `orders`, `challenges` 등 관련 CRD가 포함됐는지 본다.
- **출력 형식** · 각 행에 CRD 이름과 생성 시각이 함께 남아 있는지 확인한다.

### 2단계. Certificate의 subject 설명을 subject.yaml에 저장

```bash
kubectl explain certificate.spec.subject > ~/subject.yaml
```

```bash
cat ~/subject.yaml
```

**예상 출력에서 확인할 부분**

```text
GROUP:      cert-manager.io
KIND:       Certificate
VERSION:    v1

FIELD: subject <Object>

DESCRIPTION:
    Requested set of X509 certificate subject attributes.
    ...

FIELDS:
  countries             <[]string>
  localities            <[]string>
  organizationalUnits   <[]string>
  organizations         <[]string>
  ...
```

보기 쉽게 일부를 생략한 예시다. 설치된 버전에 따라 문구와 표시 순서는 달라질 수 있다. 실제 파일에는 `kubectl explain`의 출력을 그대로 저장한다.

> #### 두 번째 파일에서 볼 세 곳
>
> - **`KIND`** · `Certificate`를 조회했는지 확인한다.
> - **`FIELD`** · `subject`가 선택됐는지 확인한다.
> - **`DESCRIPTION`과 `FIELDS`** · 주체 정보의 의미와 하위 필드 설명이 포함됐는지 본다.

파일이 비어 있다면 `> ~/파일명` 부분을 잠시 빼고 명령을 실행해 오류나 검색 결과를 확인한다. 올바른 결과가 보이면 `>`를 다시 붙여 저장한다. 같은 파일에 `>>`로 이어 쓰면 이전 결과가 중복될 수 있다.

## Part 7. 능동적 복습

**1. `kubectl get crds`와 `kubectl get certificates`의 결과는 어떻게 다를까?**

> **정답 및 해설** · `get crds`는 클러스터에 등록된 리소스 정의 목록을 보여 준다. `get certificates`는 현재 네임스페이스에 만들어진 Certificate 객체를 보여 준다. 첫 번째 작업은 정의 목록을 요구한다.

**2. 파일 이름이 `resources.yaml`인데 왜 `-o yaml`을 생략할까?**

> **정답 및 해설** · `.yaml`은 지문이 지정한 파일 이름의 일부다. 출력 조건은 `default output format`이므로 `kubectl get`의 기본 표를 유지한다.

**3. `subject`에 입력할 수 있는 항목들이 궁금할 때 어떤 명령을 떠올려야 할까?**

> **정답 및 해설** · `kubectl explain certificate.spec.subject`다. `explain`은 리소스 이름 뒤에 점을 붙여 원하는 필드까지 내려갈 수 있다.

## Part 8. 실전 훈련

### 훈련 1. 지문의 동사에 맞는 명령 고르기

다음 두 요청을 읽고 `kubectl` 뒤에 올 명령을 각각 떠올려 보자.

- **A** · `Create a list of all cert-manager Custom Resource Definitions.`
- **B** · `Extract the documentation for the subject field.`

#### 정답 및 해설

| 요청 | 명령 | 판단 근거 |
| --- | --- | --- |
| A | `kubectl get crds` | `list`는 목록 조회다. 이후 `grep`으로 범위를 좁힌다. |
| B | `kubectl explain certificate.spec.subject` | `documentation`은 필드 설명을 찾으라는 뜻이다. |

### 훈련 2. 빠지는 항목 없이 검색어 고르기

다음 네 줄에서 cert-manager 관련 CRD는 모두 남기고 Calico 관련 CRD는 제외하려고 한다.

```text
certificates.cert-manager.io
issuers.cert-manager.io
orders.acme.cert-manager.io
ippools.crd.projectcalico.org
```

`grep certificate`와 `grep cert-manager.io` 중 어느 쪽이 적합할까?

#### 정답 및 해설

```bash
kubectl get crds | grep cert-manager.io
```

세 줄 모두에 들어 있는 `cert-manager.io`를 사용한다. `certificate`로 검색하면 `issuers`와 `orders`를 놓친다. 이렇게 검색어를 고를 때는 리소스 이름 뒤에 붙은 공통 부분을 살핀다.

### 훈련 3. 잘못된 명령에서 감점 요소 두 개 찾기

아래 명령을 원문 조건에 맞게 고쳐 보자.

```text
kubectl get crds -o name | grep cert-manager.io > ~/resource.yaml
```

#### 정답 및 해설

```bash
kubectl get crds | grep cert-manager.io > ~/resources.yaml
```

1. 기본 표를 유지하려면 `-o name`을 뺀다. `-o yaml` 이외의 출력 지정 옵션도 첫 번째 작업에서는 사용하지 않는다.
2. 파일 이름을 `resource.yaml`에서 복수형 `resources.yaml`로 고친다.

### 훈련 4. YAML을 보고 필드 경로 조합하기

아래 Certificate에서 `subject` 전체의 설명을 `~/subject.yaml`에 저장하라는 요청을 받았다. 리소스 이름과 어느 깊이까지의 경로가 필요할까?

```yaml
kind: Certificate
metadata:
  name: shop-tls
spec:
  subject:
    organizations:
      - example-company
```

#### 정답 및 해설

```bash
kubectl explain certificate.spec.subject > ~/subject.yaml
```

`kind`에서 `certificate`를 떠올리고 `spec` 아래 `subject`까지 연결한다. `shop-tls`는 개별 객체 이름이라 필요 없다. `organizations`까지 내려가면 조직명만 설명하게 되어 요청 범위가 좁아진다.

### 훈련 5. 지문만 보고 풀기

> You must connection to the correct host.  
> Failure to do so may result in a zero score.

```text
[candidate@base] $ ssh cka0001
```

**TASK**

> Verify the cert-manager application which has been deployed in the cluster.
>
> Create a list of all cert-manager Custom Resource Definitions (CRDs) and save it to `~/resources.yaml`.
>
> Make sure kubectl's default output format and use kubectl to list CRDs.
>
> Do not set an output format  
> Failure to do so sill result in a reduced score.
>
> Using kubectl, extract the documentation for the subject.
>
> specification field of the Certificate Custom Resource and save it to `~/subject.yaml`.
>
> You may use any output format that kubectl supports.

#### 정답 및 해설

**① 지정된 호스트에 접속해 CRD 목록 저장**

```bash
ssh cka0001
kubectl get crds | grep cert-manager.io > ~/resources.yaml
cat ~/resources.yaml
```

기본 표에서 cert-manager 관련 행만 저장한다. 파일명에 `resources`의 `s`가 있는지, 출력 옵션을 생략했는지 확인한다.

**② Certificate의 subject 필드 설명 저장**

```bash
kubectl explain certificate.spec.subject > ~/subject.yaml
cat ~/subject.yaml
```

`Certificate`의 `subject` 필드 설명이 보이면 된다. 이 문제에서 제출할 결과물은 두 명령의 출력을 저장한 파일 두 개다.

## Part 9. 최종 복습

> #### 지문을 읽고 떠올릴 세 가지
>
> - **`list of all ... CRDs`** · `get crds`로 정의 목록을 조회하고 `grep`으로 관련 행을 남긴다.
> - **`default output format`** · 출력 형식 옵션을 생략한다.
> - **`documentation for the subject`** · `explain certificate.spec.subject`로 필드 설명을 가져온다.

- [ ] `cka0001`에 접속해 작업했다.
- [ ] `~/resources.yaml`에 cert-manager 관련 CRD를 모두 저장했다.
- [ ] 첫 명령에서 `-o`나 `--output`을 사용하지 않았다.
- [ ] `~/subject.yaml`에는 `Certificate`의 `spec.subject` 설명이 들어 있다.
- [ ] 두 파일을 읽어 경로와 내용을 확인했다.

**한 문장 복습** · 목록은 `get`, 설명은 `explain`, 파일 저장은 `>`를 사용한다.
