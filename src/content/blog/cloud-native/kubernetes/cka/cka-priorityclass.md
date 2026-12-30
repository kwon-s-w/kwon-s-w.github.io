---
title: "[CKA] PriorityClass"
description: "기존 사용자 정의 우선순위를 비교해 high-priority를 만들고 busybox-logger에 적용합니다."
pubDate: "2026-12-30"
slug: "cka-priorityclass"
topic: "cloud-native/kubernetes/cka"
category: "CKA"
tags: []
draft: false
---

# CKA 실전 5-2 | PriorityClass를 만들고 busybox-logger에 우선순위 적용하기

`kubectl get priorityclass`를 실행했더니 가장 큰 숫자가 `2000001000`이다. 지문에서 가장 높은 값보다 1만큼 작게 만들라고 했으니 `2000000999`를 넣으면 될까?

여기서 놓치기 쉬운 단어는 **`user-defined`**다. 먼저 시스템이 만든 클래스를 제외한다. 그다음 현재 클러스터에 있는 사용자 정의 클래스 중 가장 큰 값을 찾아 1을 뺀다.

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

**Quick Reference** · [PriorityClass](https://kubernetes.io/docs/concepts/scheduling-eviction/pod-priority-preemption/) · [Pod](https://kubernetes.io/docs/concepts/workloads/pods/pod-lifecycle/)

> You must connection to the correct host.  
> Failure to do so may result in a zero score.

```text
[candidate@base] $ ssh cka0001
```

**TASK**

> Create a new **PriorityClass** named **high-priority** for user-workloads with a value that is **one less than the highest existing user-defined priority class value**.
>
> Patch the existing **Deployment busybox-logger** running in the **priority** namespace to use the **high-priority** priority class.
>
> Ensure that the busybox-logger Deployment **rolls out successfully** with the new priority class set.
>
> It is expected that Pods from other Deployments running in the priority namespace are evicted.
>
> **Do not modify other Deployments** running in the priority namespace. Failure to do so may result in a reduced score.

### 지문에서 무엇을 만들고 어디까지 수정할까?

| 지문에서 찾을 표현 | 실제로 할 일 |
| --- | --- |
| `Create a new PriorityClass` | `high-priority`라는 우선순위 클래스를 만든다. |
| `highest existing user-defined` | 이미 존재하는 사용자 정의 클래스만 골라 가장 큰 `VALUE`를 찾는다. |
| `one less than` | 찾은 값에서 정확히 1을 뺀다. |
| `Patch the existing Deployment` | `priority` 네임스페이스의 기존 `busybox-logger`를 편집한다. |
| `rolls out successfully` | 새 우선순위를 사용한 파드로 교체가 끝났는지 확인한다. |
| `Do not modify other Deployments` | 다른 Deployment의 복제본 수나 설정은 그대로 둔다. |

### 비슷하게 생긴 이름 세 개 구별하기

> #### 명령어를 입력하기 전에 정할 세 가지
>
> - **`priority`** · 작업 대상이 있는 네임스페이스다. `-n priority`에 쓴다.
> - **`busybox-logger`** · 기존 Deployment 이름이다. `kubectl edit`으로 연다.
> - **`high-priority`** · 새 PriorityClass 이름이다. 파드 템플릿의 `priorityClassName`에 쓴다.

`for user-workloads`는 사용자 워크로드에 쓸 클래스라는 뜻이다. `user-workloads`라는 네임스페이스를 만들거나 찾아갈 필요는 없다.

## Part 2. 핵심 개념

### 우선순위 숫자와 이름을 왜 따로 쓸까?

**PriorityClass**는 파드가 사용할 우선순위에 이름을 붙이는 Kubernetes 리소스다. 값이 클수록 우선순위가 높다. 예를 들어 `high-priority`에 `999999999`를 지정하면 파드 설정에서는 그 이름으로 우선순위를 선택할 수 있다. [파드 생성 시 지정한 클래스가 없으면 생성 요청이 거부된다.](https://kubernetes.io/docs/concepts/scheduling-eviction/pod-priority-preemption/#pod-priority)

```mermaid
flowchart LR
    accTitle: 파드 템플릿이 이름으로 PriorityClass를 참조하고 새 파드에 숫자 우선순위가 적용되는 과정
    T["파드 템플릿
high-priority"]:::op -->|클래스 조회| P["새 파드
999999999"]:::ok
    classDef op fill:#e0edff,stroke:#3674ce,color:#103e82,stroke-width:1.5px
    classDef ok fill:#dcf8ee,stroke:#149174,color:#075b49,stroke-width:1.5px
```

| 어디에서 볼까? | 무엇을 적거나 확인할까? |
| --- | --- |
| PriorityClass의 `metadata.name` | `high-priority`라는 이름을 정한다. |
| PriorityClass의 `value` | 계산한 정수 `999999999`를 적는다. |
| Deployment의 `spec.template.spec.priorityClassName` | 앞에서 정한 이름 `high-priority`를 적는다. |
| 새 파드의 `kubectl describe` 출력 | `Priority Class Name`에는 이름이, `Priority`에는 숫자가 표시된다. |

PriorityClass는 **클러스터 전체에서 사용할 수 있는 리소스**다. 그래서 PriorityClass를 만들 때 `metadata.namespace`를 넣지 않는다. 반면 Deployment와 파드는 네임스페이스에 속하므로 이 문제에서는 `-n priority`로 대상을 지정한다.

### 우선순위가 높으면 다른 파드가 반드시 종료될까?

스케줄러는 배치를 기다리는 파드 중 우선순위가 높은 파드를 먼저 고려한다. 조건에 맞는 노드에 충분한 자원이 있으면 기존 파드를 그대로 두고 새 파드를 배치한다.

자리가 부족할 때는 **선점(Preemption)**이 일어날 수 있다. 우선순위가 낮은 파드를 내보내면 새 파드가 들어갈 수 있는지 스케줄러가 판단하는 과정이다.

```mermaid
flowchart TD
    accTitle: 새 파드의 배치 가능 여부와 낮은 우선순위 파드의 선점 조건
    A["새 busybox-logger 파드"]:::op --> B{"지금 배치할
노드가 있나?"}:::check
    B -->|예| C["기존 파드 유지
새 파드 배치"]:::ok
    B -->|아니요| D{"우선순위가 낮은
파드를 내보내면
자리가 날까?"}:::check
    D -->|예| E["선점 대상 종료 후
새 파드 배치 시도"]:::cfg
    D -->|아니요| F["배치 대기
Pending"]:::base
    classDef op fill:#e0edff,stroke:#3674ce,color:#103e82,stroke-width:1.5px
    classDef check fill:#fff1cc,stroke:#cc8118,color:#82410c,stroke-width:1.5px
    classDef ok fill:#dcf8ee,stroke:#149174,color:#075b49,stroke-width:1.5px
    classDef cfg fill:#eee9ff,stroke:#8761d6,color:#4a2686,stroke-width:1.5px
    classDef base fill:#edf2f8,stroke:#718399,color:#24374e,stroke-width:1.5px
```

지문의 `are evicted`는 다른 Deployment의 파드가 밀려날 수 있다는 설명이다. **이 문제에서 직접 수정할 Deployment는 `busybox-logger` 하나뿐이다.** 공간을 만들려고 다른 파드를 직접 삭제하거나 다른 Deployment의 복제본 수를 줄이지 않는다.

## Part 3. 명령어와 YAML 읽기

### 기존 우선순위 조회하기

```bash
kubectl get priorityclass
```

`get`은 목록을 조회하고 `priorityclass`는 조회할 리소스 종류를 지정한다. 출력의 `NAME`과 `VALUE` 두 열에 집중한다.

### 파일을 따로 만들지 않고 PriorityClass 생성하기

```bash
k apply -f - <<EOF
apiVersion: scheduling.k8s.io/v1
kind: PriorityClass
metadata:
  name: high-priority
value: 999999999
EOF
```

| 구성 요소 | 의미 |
| --- | --- |
| `k` | 시험 환경에서 `kubectl`을 줄여 쓰는 별칭이다. |
| `apply` | 전달한 설정을 클러스터에 반영한다. |
| `-f -` | 설정 파일의 내용을 표준 입력에서 읽는다. |
| `<<EOF`와 마지막 `EOF` | 두 줄 사이에 작성한 YAML을 셸이 명령에 전달한다. 마지막 `EOF`는 줄 맨 앞에 쓴다. |

> #### PriorityClass YAML에서 확인할 위치
>
> - **`apiVersion`** · `scheduling.k8s.io/v1`을 사용한다.
> - **`kind`** · `PriorityClass`를 적는다.
> - **`metadata.name`** · 지문에 지정된 이름 `high-priority`를 넣는다.
> - **`value`** · 계산한 정수를 따옴표 없이 쓴다. `metadata`와 같은 깊이에 둔다.

PriorityClass에는 `spec` 필드가 없다. `value`를 `name`과 나란히 두면 `metadata` 안에 들어가므로 줄 맨 앞에서 시작한다.

### 기존 Deployment의 파드 템플릿 찾기

```bash
kubectl edit -n priority deploy busybox-logger
```

`edit`은 기존 리소스를 편집기로 여는 명령이고 `deploy`는 Deployment의 약어다. 지문의 `Patch`는 기존 Deployment에 변경을 반영하라는 뜻이다. 해설에서는 `kubectl edit`으로 수정한다.

```yaml
spec:
  template:
    spec:
      priorityClassName: high-priority
      containers:
        - name: busybox
          image: busybox
```

위 코드는 위치를 보여 주는 예시다. 편집기에서는 **`containers:` 바로 위에 같은 들여쓰기로 한 줄만 추가**한다. 우선순위는 파드 전체에 적용되므로 컨테이너 이름이나 이미지가 들어 있는 목록 안쪽에 넣지 않는다.

## Part 4. 문제 해결 전략

### 해설의 999999999는 어디에서 나왔을까?

다음은 **해설의 계산 조건을 보여 주기 위해 만든 조회 예시**다. 실제 클러스터에서는 클래스 이름과 숫자가 다를 수 있다.

```text
NAME                      VALUE
batch                     5000
business-critical         1000000000
system-cluster-critical   2000000000
system-node-critical      2000001000
```

지문의 긴 표현을 세 부분으로 나눈다.

| 읽을 표현 | 판단 | 예시에서 남은 값 |
| --- | --- | --- |
| ① `user-defined` | 시스템 기본 클래스 두 개를 제외한다. | `5000`, `1000000000` |
| ② `highest existing` | 남은 값 중 가장 큰 값을 고른다. | `1000000000` |
| ③ `one less than` | 선택한 값에서 1을 뺀다. | **`999999999`** |

Kubernetes에서 사용자가 정의할 수 있는 우선순위의 상한은 `1000000000`이다. 이보다 큰 값은 시스템용으로 예약되어 있다. 사용자 정의 클래스 이름은 `system-`으로 시작할 수 없다.

**허용되는 최댓값과 현재 존재하는 최댓값은 다를 수 있다.** 이 차이가 문제의 핵심이다.

| 조회 결과 | 새 `high-priority`의 `value` |
| --- | --- |
| 사용자 정의 최댓값이 `1000000000` | `999999999` |
| 사용자 정의 최댓값이 `50000` | `49999` |
| 시스템 기본 클래스 두 개만 보임 | 계산할 기준값이 없다. 지정된 호스트와 지문을 다시 확인한다. |

### 작업 순서에 이유 붙이기

1. **먼저 조회한다.** 새 클래스를 만들기 전에 기존 사용자 정의 최댓값을 찾는다.
2. **그다음 클래스를 만든다.** 새 파드가 생성될 때 `high-priority`라는 이름으로 우선순위 값을 찾을 수 있어야 한다.
3. **기존 Deployment에 이름을 연결한다.** 파드 템플릿이 변경되면 새 설정을 사용하는 파드로 교체가 진행된다. 이 과정을 롤아웃(rollout)이라고 한다.
4. **결과를 두 범위에서 확인한다.** Deployment 전체의 교체가 끝났는지 확인하고, 새 파드에서 실제 우선순위 이름과 값을 읽는다.

## Part 5. 공식 문서 탐색

Quick Reference의 **PriorityClass**를 열고 페이지에서 `Example PriorityClass`를 찾는다. 이 문제에서는 같은 페이지에서 생성 예시와 파드에 연결하는 방법을 모두 볼 수 있다.

| 막힌 부분 | 문서에서 찾을 영어 |
| --- | --- |
| PriorityClass의 필드와 시스템 예약값 | [Pod Priority and Preemption](https://kubernetes.io/docs/concepts/scheduling-eviction/pod-priority-preemption/#priorityclass)에서 `system-cluster-critical`과 `Example PriorityClass`를 찾는다. |
| 파드에 이름을 넣는 위치 | 같은 문서에서 `priorityClassName: high-priority`와 `containers:`의 들여쓰기를 비교한다. |
| 다른 파드가 밀려나는 이유 | [Preemption](https://kubernetes.io/docs/concepts/scheduling-eviction/pod-priority-preemption/#preemption)에서 `lower priority`를 찾는다. |
| 배포 완료를 확인하는 방법 | [kubectl rollout status](https://kubernetes.io/docs/reference/kubectl/generated/kubectl_rollout/kubectl_rollout_status/)에서 `deployment/nginx`를 찾는다. |

**문서 적용 연습** · 공식 예시에는 `name: high-priority`, `value: 1000000`, `globalDefault: false`, `description`이 있다. 현재 사용자 정의 최댓값이 `70000`이면 어떻게 바꿔야 할까?

> **정답 및 해설** · 이름은 지문과 같으므로 유지하고 `value`는 `69999`로 바꾼다. `globalDefault`와 `description`은 이번 풀이에서 생략할 수 있다. 이 클래스를 다른 파드의 기본값으로 설정할 필요도 없다.

선점을 막는 예시에는 `preemptionPolicy: Never`가 있다. 이번 문제는 다른 파드가 밀려날 수 있다고 설명한다. 해당 필드를 생략하면 기본값인 `PreemptLowerPriority`가 적용되어 낮은 우선순위의 파드를 선점할 수 있다.

시험 중에는 Quick Reference와 Kubernetes 문서 자체 검색을 활용하고 외부 검색 결과는 열지 않는다. [Linux Foundation 허용 자료](https://docs.linuxfoundation.org/tc-docs/certification/certification-resources-allowed) · [시험 환경의 k 별칭과 Tab 자동 완성](https://docs.linuxfoundation.org/tc-docs/certification/tips-cka-and-ckad)

2026년 12월 30일 확인 기준으로 [CKA 시험 환경](https://docs.linuxfoundation.org/tc-docs/certification/faq-cka-ckad-cks)은 v1.37, [Kubernetes 최신 릴리스](https://kubernetes.io/releases/)는 v1.38.0이다. 이 문제는 [CKA 커리큘럼](https://github.com/cncf/curriculum/blob/main/cka/README.md)의 Workloads & Scheduling 영역 중 파드 스케줄링과 관련된다.

## Part 6. 실전 풀이

문제에 지정된 호스트로 접속한다.

```bash
ssh cka0001
```

### 1단계. 기존 값을 확인하고 PriorityClass 생성

```bash
kubectl get priorityclass
```

출력에서 `system-cluster-critical`과 `system-node-critical`을 제외한다. 남은 클래스의 `VALUE` 중 가장 큰 값에서 1을 뺀다. 아래는 해설처럼 사용자 정의 최댓값이 `1000000000`인 경우다.

```bash
k apply -f - <<EOF
apiVersion: scheduling.k8s.io/v1
kind: PriorityClass
metadata:
  name: high-priority
value: 999999999
EOF
```

현재 환경의 사용자 정의 최댓값이 다르면 위의 `value`를 계산 결과로 바꿔 실행한다. 처음 생성했을 때 예상되는 출력은 다음과 같다.

```text
priorityclass.scheduling.k8s.io/high-priority created
```

### 2단계. busybox-logger의 파드 템플릿에 한 줄 추가

```bash
kubectl edit -n priority deploy busybox-logger
```

`vi`에서 `/containers:`를 입력하고 Enter를 누른다. 찾은 위치가 `spec.template.spec` 안인지 확인한다. `containers:` 바로 위에서 새 줄을 열려면 대문자 `O`를 누른다.

**추가할 한 줄**

```yaml
priorityClassName: high-priority
```

**수정 후 위치 예시**

```yaml
spec:
  template:
    spec:
      priorityClassName: high-priority
      containers:
        - name: busybox
          image: busybox
```

`priorityClassName`과 `containers`의 첫 글자가 세로로 맞는지 확인한다. 기존 컨테이너 이름, 이미지, 복제본 수는 유지한다. `Esc`를 누른 뒤 `:wq`로 저장한다.

`kubectl edit`으로 저장하면 변경 사항이 반영된다. [Deployment의 파드 템플릿 변경](https://kubernetes.io/docs/concepts/workloads/controllers/deployment/#updating-a-deployment)으로 롤아웃이 시작되므로 별도 재시작 명령은 필요 없다.

### 3단계. 배포 완료와 새 파드의 우선순위 확인

**① Deployment의 롤아웃 확인**

```bash
kubectl rollout status deployment/busybox-logger -n priority
```

원문에 `rolls out successfully`가 있으므로 교체가 끝났는지 확인한다. 이 명령은 진행 상황을 지켜보다가 완료되면 다음과 같은 메시지를 보여 준다.

```text
deployment "busybox-logger" successfully rolled out
```

**② 새 파드의 Priority 확인**

터미널에 `kubectl describe -n priority pod busybox-logger-`까지 입력한 뒤 **Tab**을 눌러 파드 이름을 완성한다. 후보가 여러 개라면 `kubectl get pods -n priority`에서 새로 실행 중인 파드를 고른다.

아래 명령의 파드 이름 뒷부분은 예시다.

```bash
kubectl describe -n priority pod busybox-logger-7b8c9df5f6-k2m7p
```

예상 출력에서 두 줄을 찾는다.

```text
Priority:             999999999
Priority Class Name:  high-priority
```

> #### 완료 조건 읽기
>
> - **`successfully rolled out`** · 대상 Deployment가 새 파드로 교체를 마쳤다.
> - **`Priority Class Name`** · 새 파드가 `high-priority` 클래스를 사용한다.
> - **`Priority`** · 새 파드의 숫자가 처음 계산한 값과 일치한다.

다른 Deployment의 파드가 계속 실행 중이어도 직접 삭제하지 않는다. 선점이 실제로 필요한지는 노드의 배치 상황에 따라 달라진다.

## Part 7. 능동적 복습

**1. `highest existing user-defined`에서 `existing`을 놓치면 어떤 실수를 할까?**

> **정답 및 해설** · 클러스터에 어떤 클래스가 있는지 살피지 않고 사용자 정의 상한인 `1000000000`에서 무조건 1을 빼게 된다. 먼저 `kubectl get priorityclass`로 현재 값을 읽어야 한다.

**2. PriorityClass의 `value`에는 숫자를 쓰는데 Deployment에는 무엇을 쓸까?**

> **정답 및 해설** · `spec.template.spec.priorityClassName`에 클래스 이름인 `high-priority`를 쓴다. 새 파드가 생성될 때 클래스 이름을 통해 실제 우선순위가 정해진다.

**3. PriorityClass 생성 명령에는 `-n priority`가 없는데 Deployment 편집 명령에는 왜 있을까?**

> **정답 및 해설** · PriorityClass는 클러스터 범위의 리소스다. Deployment는 네임스페이스에 속하므로 `priority`에 있는 `busybox-logger`를 지정해야 한다.

## Part 8. 실전 훈련

### 훈련 1. 숫자를 고르는 기준 찾기

지문은 `one less than the highest existing user-defined priority class value`를 요구한다. 다음 목록에서 새 클래스의 `value`를 구해 보자.

```text
NAME                      VALUE
batch                     300
frontend                  15000
system-cluster-critical   2000000000
system-node-critical      2000001000
worker                    8000
```

#### 정답 및 해설

**`14999`**다. 시스템 클래스 두 개를 제외하면 `300`, `15000`, `8000`이 남는다. 그중 가장 큰 `15000`에서 1을 뺀다. 목록의 마지막 항목이 가장 큰 값이라는 보장은 없다.

### 훈련 2. PriorityClass YAML 완성하기

방금 계산한 값으로 `high-priority`를 만들려고 한다. 다음 초안에서 불필요한 필드를 빼고 잘못된 위치를 고쳐 보자.

```text
apiVersion: scheduling.k8s.io/v1
kind: PriorityClass
metadata:
  name: high-priority
  namespace: priority
spec:
  value: 14999
```

#### 정답 및 해설

```yaml
apiVersion: scheduling.k8s.io/v1
kind: PriorityClass
metadata:
  name: high-priority
value: 14999
```

PriorityClass는 클러스터 전체에서 사용하므로 `namespace`를 뺀다. `value`는 `apiVersion`, `kind`, `metadata`와 같은 깊이에 둔다.

### 훈련 3. 파드 템플릿에서 한 줄의 위치 찾기

다음은 기존 Deployment의 일부다. `priorityClassName: high-priority`를 ①, ②, ③ 중 어디에 추가해야 할까?

```text
spec:
  ①
  template:
    spec:
      ②
      containers:
        - name: busybox
          ③
          image: busybox
```

#### 정답 및 해설

**②**다. ①은 Deployment 자체의 설정이고, ③은 개별 컨테이너의 설정이다. 파드 전체에 적용할 우선순위는 `spec.template.spec`에 넣는다.

```yaml
spec:
  template:
    spec:
      priorityClassName: high-priority
      containers:
        - name: busybox
          image: busybox
```

### 훈련 4. 다른 파드가 밀려난다는 문장 해석하기

`busybox-logger`의 새 파드가 배치를 기다리고 있다. 같은 네임스페이스에 다른 Deployment가 실행 중이다. 지문에는 다음 두 문장이 함께 있다.

> It is expected that Pods from other Deployments running in the priority namespace are evicted.
>
> Do not modify other Deployments running in the priority namespace.

자리를 만들기 위해 다른 Deployment의 복제본 수를 줄여도 될까? 새 클래스에 `preemptionPolicy: Never`를 넣어야 할까?

#### 정답 및 해설

**다른 Deployment는 그대로 두고 새 클래스에는 기본 선점 정책을 사용한다.** 첫 문장은 스케줄러가 낮은 우선순위의 파드를 내보낼 수 있다는 설명이다. 두 번째 문장은 내가 수정할 수 있는 범위를 정한다. `Never`를 넣으면 새 파드가 낮은 우선순위 파드를 선점할 수 없게 된다.

### 훈련 5. 지문만 보고 풀기

> You must connection to the correct host.  
> Failure to do so may result in a zero score.

```text
[candidate@base] $ ssh cka0001
```

**TASK**

> Create a new PriorityClass named high-priority for user-workloads with a value that is one less than the highest existing user-defined priority class value.
>
> Patch the existing Deployment busybox-logger running in the priority namespace to use the high-priority priority class.
>
> Ensure that the busybox-logger Deployment rolls out successfully with the new priority class set.
>
> It is expected that Pods from other Deployments running in the priority namespace are evicted.
>
> Do not modify other Deployments running in the priority namespace. Failure to do so may result in a reduced score.

#### 정답 및 해설

**① 사용자 정의 최댓값을 확인하고 PriorityClass 생성**

```bash
ssh cka0001
kubectl get priorityclass
```

시스템 클래스를 제외하고 가장 큰 값이 `1000000000`이면 `999999999`를 사용한다.

```bash
k apply -f - <<EOF
apiVersion: scheduling.k8s.io/v1
kind: PriorityClass
metadata:
  name: high-priority
value: 999999999
EOF
```

**② 기존 busybox-logger만 수정**

```bash
kubectl edit -n priority deploy busybox-logger
```

`spec.template.spec`에서 `containers:`와 같은 깊이에 다음 한 줄을 넣고 저장한다.

```yaml
priorityClassName: high-priority
```

**③ 롤아웃 완료 후 새 파드의 설정 확인**

```bash
kubectl rollout status deployment/busybox-logger -n priority
```

`busybox-logger-` 뒤에서 Tab으로 실제 파드 이름을 완성한다. 다음은 이름을 완성한 예시다.

```bash
kubectl describe -n priority pod busybox-logger-7b8c9df5f6-k2m7p
```

롤아웃 성공 메시지가 나오고 새 파드의 `Priority Class Name`이 `high-priority`이며 `Priority`가 계산한 숫자와 일치하면 된다. 다른 Deployment는 수정하지 않는다.

## Part 9. 최종 복습

> #### 지문을 읽고 떠올릴 세 가지
>
> - **`one less than the highest existing user-defined`** · 시스템 클래스를 제외한 현재 최댓값에서 1을 뺀다.
> - **`use the high-priority priority class`** · 파드 템플릿의 `priorityClassName`에 이름을 연결한다.
> - **`are evicted`** · 선점은 스케줄러가 처리한다. 다른 Deployment는 그대로 둔다.

- [ ] `kubectl get priorityclass`로 기존 사용자 정의 최댓값을 확인했다.
- [ ] `high-priority`의 `value`가 그 값보다 정확히 1 작다.
- [ ] `priority` 네임스페이스의 `busybox-logger`만 수정했다.
- [ ] `priorityClassName`과 `containers`가 같은 깊이에 있다.
- [ ] Deployment가 롤아웃을 성공적으로 마쳤다.
- [ ] 새 파드의 `Priority Class Name`과 `Priority`가 의도한 이름과 값이다.

**한 문장 복습** · 기존 사용자 정의 최댓값에서 1을 빼서 클래스를 만들고, 그 이름을 `busybox-logger`의 파드 템플릿에 넣는다.
