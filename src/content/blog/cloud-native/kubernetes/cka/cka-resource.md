---
title: "[CKA] Resource"
description: "노드에 남은 CPU와 메모리를 계산해 WordPress 파드 3개에 요청량을 균등하게 배분합니다."
pubDate: "2026-12-30"
slug: "cka-resource"
topic: "cloud-native/kubernetes/cka"
category: "CKA"
tags: []
draft: false
---

# CKA 실전 5-2 | WordPress 파드 3개에 CPU와 메모리 나눠 주기

WordPress 파드 3개를 실행해야 하는데, 풀이의 첫 단계는 `replicas: 0`이다. 왜 기존 파드를 모두 내리는 것부터 시작할까?

**기존 WordPress 파드에 배정한 자원까지 다시 나눠 줄 수 있도록 하기 위해서다.** 기존 파드가 모두 종료되면 다른 파드들이 요청한 양만 남는다. 그때부터 새 WordPress 파드 3개에 얼마씩 줄 수 있는지 계산하기가 쉬워진다.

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

**Quick Reference** · [Resource](https://kubernetes.io/docs/concepts/configuration/manage-resources-containers/) · [Memory](https://kubernetes.io/docs/tasks/administer-cluster/manage-resources/memory-default-namespace/) · [CPU](https://kubernetes.io/docs/tasks/administer-cluster/manage-resources/cpu-default-namespace/)

> You must connection to the correct host.  
> Failure to do so may result in a zero score.

```text
[candidate@base] $ ssh cka0001
```

**TASK**

> A WordPress application with **3 replicas** in the **relative-fawn** namespace consists of: cpu 1 memory 1024Mi
>
> Adjust all Pod resource requests as follows:
>
> - Divide node resources evenly across all 3 pods.
> - Give each Pod a fair share of CPU and memory.
> - Add enough overhead to keep the node stable.
>
> Use the **exact same requests** for both containers and init containers. You are not required to change any resource limits.
>
> It may help to temporarily scale the WordPress Deployment to **0 replicas** while updating the resource requests.
>
> After updates, confirm:
>
> - WordPress keeps 3 replicas.
> - All Pods are running and ready.

### 지문에서 계산 조건과 수정 범위 찾기

| 지문에서 찾을 표현 | 실제로 할 일 |
| --- | --- |
| `3 replicas`, `relative-fawn` | `relative-fawn`의 `wordpress` Deployment를 수정하고 최종 복제본 수를 3으로 맞춘다. |
| `Divide node resources evenly` | 노드에서 배정할 수 있는 CPU와 메모리를 각각 계산해 세 파드에 똑같이 나눈다. |
| `enough overhead` | 세 파드를 배치한 뒤에도 노드에 자원 여유를 남긴다. |
| `exact same requests` | 기존 일반 컨테이너와 초기화 컨테이너의 CPU 요청량을 서로 맞추고, 메모리 요청량도 서로 맞춘다. |
| `not required to change ... limits` | 기존 `limits`는 유지한다. |
| `temporarily ... 0 replicas` | 계산하는 동안 잠시 0으로 줄여도 된다. |
| `running and ready` | 새 파드 3개가 모두 실행 중이고 준비를 마쳤는지 확인한다. |

`cpu 1 memory 1024Mi`는 지문에 나온 앱의 기존 자원 정보다. **노드 전체의 CPU와 메모리는 `kubectl describe nodes`로 따로 읽어야 한다.**

> #### 2026년 5월 15일 업데이트 반영
>
> - **CPU 요청량** · `requests.cpu: 400m`
> - **메모리 요청량** · `requests.memory: 400Mi`
> - **적용 범위** · 위 두 값은 업데이트된 실습 해설의 값이다. 지문은 구체적인 여유량이나 비율을 지정하지 않았다. 다른 환경에서는 해당 노드의 수치를 확인한다.

## Part 2. 핵심 개념

### 파드가 들어갈 자리는 어떤 숫자로 판단할까?

스케줄러는 새 파드를 어느 노드에 배치할지 결정한다. 이때 CPU와 메모리가 충분한지 판단하는 기준이 **요청량(requests)**이다.

| 용어 | 뜻 | 이번 문제에서의 역할 |
| --- | --- | --- |
| `requests` | 컨테이너가 필요하다고 선언한 양 | 파드가 노드에 들어갈 수 있는지 계산할 때 사용한다. |
| `limits` | 컨테이너에 설정한 사용 상한 | 기존 값을 유지한다. |
| 실제 사용량 | 현재 컨테이너가 쓰고 있는 양 | `kubectl top`으로 보는 값이다. 요청량과 다를 수 있다. |

예를 들어 파드가 CPU `400m`을 요청하고 지금은 `50m`만 사용한다고 하자. 다른 파드가 들어갈 자리를 계산할 때는 이미 `400m`이 배정된 것으로 본다.

### CPU와 메모리 단위 맞추기

> #### 계산 전에 단위부터 통일
>
> | 자원 | 변환 기준 |
> | --- | --- |
> | CPU | `1 CPU = 1000m`, 따라서 `400m = 0.4 CPU` |
> | 메모리 | `1Gi = 1024Mi`, `1Mi = 1024Ki` |
> | **이번 실습의 입력값** | **`cpu: 400m`, `memory: 400Mi`** |

CPU에서 `m`은 밀리CPU를 뜻한다. 메모리의 `Mi`는 메비바이트 단위다. 메모리에 `400m`이라고 쓰면 0.4바이트라는 전혀 다른 양을 요청하게 된다.

### 일반 컨테이너와 초기화 컨테이너를 더해야 할까?

**일반 초기화 컨테이너(init container)**는 앱이 시작되기 전에 준비 작업을 마치고 종료한다. 예를 들어 초기화 컨테이너가 디렉터리를 준비하고 나면 그다음에 WordPress가 실행된다.

```mermaid
flowchart LR
    accTitle: 초기화가 종료된 뒤 앱이 실행되므로 같은 요청량을 두 번 더하지 않는 예
    I["초기화
400m
400Mi"]:::cfg -->|종료| W["WordPress
400m
400Mi"]:::op
    classDef cfg fill:#eee9ff,stroke:#8761d6,color:#4a2686,stroke-width:1.5px
    classDef op fill:#e0edff,stroke:#3674ce,color:#103e82,stroke-width:1.5px
```

일반 초기화 컨테이너 하나와 앱 컨테이너 하나가 순서대로 실행되면 두 단계 중 큰 요청량을 자원별로 사용한다. 이 예시에서 파드 한 개에 필요한 양은 **CPU `400m`, 메모리 `400Mi`**다.

| 실행 구조 | 각 컨테이너에 `400m`, `400Mi`를 설정했을 때 파드 요청량 |
| --- | --- |
| WordPress 한 개 | `400m`, `400Mi` |
| 일반 초기화 한 개가 끝난 뒤 WordPress 한 개 실행 | `400m`, `400Mi` |
| 앱 컨테이너 두 개가 동시에 실행 | `800m`, `800Mi` |

이번 계산은 해설처럼 상시 실행되는 앱 컨테이너가 한 개라고 가정한다. 그래서 **세 파드의 합계는 `1200m`, `1200Mi`**다.

## Part 3. 명령어와 YAML 읽기

### 두 번 사용하는 편집 명령

```bash
kubectl edit deploy wordpress -n relative-fawn
```

| 구성 요소 | 의미 |
| --- | --- |
| `edit` | 기존 리소스를 편집기로 열고 저장한 변경 사항을 반영한다. |
| `deploy` | Deployment의 약어다. |
| `wordpress` | 수정할 Deployment의 이름이다. |
| `-n relative-fawn` | 작업할 네임스페이스를 지정한다. |

첫 번째 편집에서는 `replicas`를 0으로 줄인다. 두 번째 편집에서는 요청량을 조정하면서 `replicas`를 3으로 되돌린다.

### 노드 출력에서 읽어야 할 두 곳

```bash
kubectl describe nodes
```

`describe`는 리소스의 상세 정보를 보여 준다. 노드는 클러스터 전체에 속하므로 네임스페이스 옵션이 필요 없다. 노드가 여러 대라면 WordPress가 배치될 수 있는 노드별로 확인한다. 한 파드에 필요한 자원은 한 노드 안에 모두 들어가야 한다.

아래는 **계산 연습을 위해 만든 노드 출력 예시**다. 기존 WordPress 파드가 모두 종료된 시점이며 관련 항목만 발췌했다.

```text
Allocatable:
  cpu:                2
  memory:             2097152Ki

Allocated resources:
  Resource   Requests    Limits
  --------   --------    ------
  cpu        600m        1000m
  memory     548Mi       900Mi
```

> #### 이름이 비슷한 두 항목 구별하기
>
> - **`Allocatable`** · 이 노드가 파드에 배정할 수 있는 전체 양이다. CPU `2`는 `2000m`, 메모리 `2097152Ki`는 `2048Mi`다.
> - **`Allocated resources`의 `Requests` 열** · 이 노드에 이미 배치된 파드들의 요청량 합계다. CPU `600m`, 메모리 `548Mi`를 읽는다.

`Capacity`는 노드 전체 용량이다. 시스템용으로 따로 확보한 자원이 있으면 파드에 할당할 수 있는 `Allocatable`이 더 작다. 계산은 `Allocatable`에서 시작한다.

### YAML에서 자주 헷갈리는 두 위치

| 바꿀 값 | Deployment에서의 위치 |
| --- | --- |
| 복제본 수 | `spec.replicas` |
| 일반 컨테이너 요청량 | `spec.template.spec.containers[].resources.requests` |
| 초기화 컨테이너 요청량 | `spec.template.spec.initContainers[].resources.requests` |

`[]`는 목록의 각 항목을 뜻한다. 기존 파일에 `initContainers`가 있으면 그 안의 요청량도 수정한다. 없다면 이 문제를 위해 초기화 컨테이너를 새로 만들 필요는 없다.

## Part 4. 문제 해결 전략

### 노드에서 파드 한 개의 요청량까지 계산하기

```text
남은 요청 가능량 = Allocatable − 기존 파드의 Requests 합계
파드 한 개의 요청량 = (남은 요청 가능량 − 남겨 둘 여유량) ÷ 3
```

앞에서 읽은 예시 수치를 넣어 보자. CPU와 메모리는 따로 계산한다.

```mermaid
flowchart TD
    accTitle: CPU와 메모리에서 기존 요청량과 여유량을 차감한 뒤 세 파드에 균등 배분하는 예
    A["WordPress 0개
기존 파드 종료 후"]:::base --> C["CPU 2000m
기존 600m 차감"]:::op
    A --> M["메모리 2048Mi
기존 548Mi 차감"]:::cfg
    C --> D["남은 1400m
여유 200m 확보"]:::op
    M --> E["남은 1500Mi
여유 300Mi 확보"]:::cfg
    D --> F["1200m ÷ 3"]:::op
    E --> G["1200Mi ÷ 3"]:::cfg
    F --> H["파드 한 개
400m · 400Mi"]:::ok
    G --> H
    classDef base fill:#edf2f8,stroke:#718399,color:#24374e,stroke-width:1.5px
    classDef op fill:#e0edff,stroke:#3674ce,color:#103e82,stroke-width:1.5px
    classDef cfg fill:#eee9ff,stroke:#8761d6,color:#4a2686,stroke-width:1.5px
    classDef ok fill:#dcf8ee,stroke:#149174,color:#075b49,stroke-width:1.5px
```

| 계산 순서 | CPU | 메모리 |
| --- | --- | --- |
| ① 기존 요청량 차감 | `2000m − 600m = 1400m` | `2048Mi − 548Mi = 1500Mi` |
| ② 여유량 확보 | `1400m − 200m = 1200m` | `1500Mi − 300Mi = 1200Mi` |
| ③ 세 파드에 균등 배분 | **`1200m ÷ 3 = 400m`** | **`1200Mi ÷ 3 = 400Mi`** |

### 여유량은 어떻게 정했을까?

해설에는 실제 노드 출력이 없으므로 `400m`과 `400Mi`를 계산한 당시의 정확한 여유량은 알 수 없다. 위 예시는 **업데이트된 값을 적용하면 얼마가 남는지** 보여 주기 위해 CPU `200m`, 메모리 `300Mi`를 여유로 둔 경우다.

지문의 `enough overhead`에는 고정 비율이 없다. 실제로는 세 파드가 쓸 양을 먼저 곱해 보고, 두 자원에 모두 여유가 남는지 검산한다. 별도의 `overhead` 필드를 추가할 필요는 없다.

> #### 같은 예시에서 파드당 600m, 600Mi를 요청한다면?
>
> - **CPU** · 세 파드에 `1800m`이 필요하다. 남은 `1400m`보다 `400m` 많다.
> - **메모리** · 세 파드에 `1800Mi`가 필요하다. 남은 `1500Mi`보다 `300Mi` 많다.
> - **판단** · 이 노드에는 세 파드가 전부 들어갈 수 없다. 어느 한 자원이라도 부족하면 배치가 막힌다.

## Part 5. 공식 문서 탐색

Quick Reference에서 **Resource**를 먼저 연다. `Allocated resources`를 검색하면 노드에 배정된 요청량을 보여 주는 예시를 찾을 수 있다.

| 막힌 부분 | 문서에서 찾을 영어 |
| --- | --- |
| 노드에서 어떤 숫자를 뺄까? | [Resource Management for Pods and Containers](https://kubernetes.io/docs/concepts/configuration/manage-resources-containers/)에서 `Allocatable`과 `Allocated resources`를 찾는다. |
| CPU와 메모리 단위는 어떻게 읽을까? | 같은 문서에서 `CPU resource units`와 `Memory resource units`를 찾는다. |
| 초기화 컨테이너 요청량을 더해야 할까? | [Init Containers](https://kubernetes.io/docs/concepts/workloads/pods/init-containers/#resource-requests-and-limits)에서 `Resource requests and limits`를 찾는다. |
| 복제본 수는 어디에 있을까? | [Deployments](https://kubernetes.io/docs/concepts/workloads/controllers/deployment/)에서 `.spec.replicas`를 찾는다. |

**문서 적용 연습** · 공식 문서의 노드 예시에서 CPU `Allocatable`은 `1800m`, CPU `Requests`는 `680m`, CPU `Limits`는 `400m`이다. 추가로 요청할 수 있는 CPU는 얼마일까?

> **정답 및 해설** · `1800m − 680m = 1120m`이다. 이미 배정된 양은 `Requests` 열에서 읽는다. 그다음에 여유량과 파드 수를 고려한다.

시험 중에는 Quick Reference와 Kubernetes 문서 자체 검색을 이용하고 외부 검색 결과는 열지 않는다. [Linux Foundation 허용 자료](https://docs.linuxfoundation.org/tc-docs/certification/certification-resources-allowed)

2026년 12월 30일 확인 기준으로 [CKA 시험 환경](https://docs.linuxfoundation.org/tc-docs/certification/faq-cka-ckad-cks)은 v1.37, [Kubernetes 최신 릴리스](https://kubernetes.io/releases/)는 v1.38.0이다. 이 문제는 [CKA 커리큘럼](https://github.com/cncf/curriculum/blob/main/cka/README.md)의 Troubleshooting 영역 중 클러스터와 애플리케이션 자원 사용량 확인과 관련이 있다.

## Part 6. 실전 풀이

문제에서 지정한 호스트에 접속한다.

```bash
ssh cka0001
```

### 1단계. WordPress 복제본 수를 잠시 0으로 변경

```bash
kubectl edit deploy wordpress -n relative-fawn
```

Deployment의 최상위 `spec`에서 `replicas`를 찾는다. `status` 아래의 숫자는 현재 상태를 나타내므로 그대로 둔다.

```yaml
spec:
  replicas: 0
```

`vi`에서는 `Esc`를 누르고 `:wq`로 저장한다. 지문의 `It may help`는 선택 가능한 방법이라는 뜻이다. 여기서는 제공된 해설 순서에 따라 잠시 0으로 줄인다. **이 동안 WordPress 서비스는 중단된다.**

```bash
kubectl get pods -n relative-fawn
```

이름이 `wordpress-`로 시작하는 기존 파드들이 목록에서 사라질 때까지 기다린다. 아직 `Terminating`인 파드가 남아 있다면 요청량 계산을 잠시 미룬다. 같은 네임스페이스의 다른 앱은 그대로 둔다.

### 2단계. 노드에서 남은 요청 가능량 확인

```bash
kubectl describe nodes
```

`Allocatable`의 CPU와 메모리를 적은 뒤, 아래쪽 `Allocated resources`의 `Requests` 열에서 이미 배정된 양을 읽는다. 노드에 있는 다른 네임스페이스의 파드도 이 합계에 포함된다.

Part 4 예시에서 남은 양은 CPU `1400m`, 메모리 `1500Mi`다. 업데이트된 요청량을 세 파드에 적용해도 되는지 확인한다.

```text
CPU       1400m  − (400m  × 3) = 200m  여유
메모리    1500Mi − (400Mi × 3) = 300Mi 여유
```

이 예시에서는 두 자원 모두 여유가 남으므로 다음 단계로 넘어간다.

### 3단계. 요청량을 바꾸고 복제본 수를 3으로 복원

```bash
kubectl edit -n relative-fawn deploy wordpress
```

첫 단계와 같은 Deployment를 연다. `-n relative-fawn`의 위치만 달라졌다. 이번에는 아래 두 곳을 **한 번에 수정한 뒤 저장**한다.

- `spec.replicas`를 `3`으로 복원한다.
- 파드 템플릿에서 각 컨테이너의 `resources.requests`를 CPU `400m`, 메모리 `400Mi`로 맞춘다.

다음은 해설의 기존 설정에 업데이트된 요청량을 반영한 발췌본이다. 실제 파일의 이미지, 포트, `limits`와 그 밖의 기존 필드는 유지한다.

```yaml
spec:
  replicas: 3
  template:
    spec:
      containers:
        - name: wordpress
          image: registry.k8s.io/hpa-example
          ports:
            - containerPort: 80
          resources:
            limits:
              cpu: 2000m
              memory: 2000Mi
            requests:
              cpu: 400m
              memory: 400Mi
```

**저장하기 전에 `initContainers:`를 검색한다.** 원문에서 일반 컨테이너와 초기화 컨테이너의 요청량을 동일하게 하라고 했다. 기존 초기화 컨테이너가 있다면 각 항목 안에서도 다음과 같이 맞춘다.

```yaml
resources:
  requests:
    cpu: 400m
    memory: 400Mi
```

이미 `resources`가 있으면 그 아래 `requests`만 편집한다. 초기화 컨테이너의 기존 `limits`도 유지한다. `kubectl edit`에서 저장하면 변경이 반영된다.

### 4단계. 파드 3개와 노드 여유량 확인

```bash
kubectl get -n relative-fawn pod
kubectl describe nodes
```

첫 번째 명령의 예상 출력이다. 실제 파드 이름의 뒷부분은 환경마다 다르다.

```text
NAME                         READY   STATUS    RESTARTS   AGE
wordpress-6b8d7ccbd9-2f9qx   1/1     Running   0          45s
wordpress-6b8d7ccbd9-8pjvz   1/1     Running   0          45s
wordpress-6b8d7ccbd9-k7m4t   1/1     Running   0          45s
```

**WordPress 파드가 3줄**이어야 하고, 각 줄의 `STATUS`가 `Running`이며 `READY`가 모두 채워져야 한다. 앱 컨테이너가 하나라면 각각 `1/1`이다.

두 번째 명령으로 같은 노드의 `Allocated resources`를 다시 본다. 다른 파드들의 요청량이 그대로라면 앞의 예시에서 결과는 다음과 같다.

| 항목 | CPU | 메모리 |
| --- | --- | --- |
| 다른 파드의 요청량 | `600m` | `548Mi` |
| WordPress 세 파드의 요청량 | `1200m` | `1200Mi` |
| 반영 후 `Requests` 합계 | `1800m` | `1748Mi` |
| **`Allocatable`에서 합계를 뺀 여유량** | **`200m`** | **`300Mi`** |

이 여유량은 스케줄러가 추가로 배정할 수 있는 양이다. 실제 CPU나 메모리 사용량은 시점에 따라 달라질 수 있다.

## Part 7. 능동적 복습

**1. `replicas: 0`으로 저장한 직후에 곧바로 계산하면 어떤 문제가 생길 수 있을까?**

> **정답 및 해설** · 종료 중인 WordPress 파드의 요청량이 아직 노드 합계에 남아 있을 수 있다. 기존 파드가 사라진 뒤 읽어야 WordPress에 다시 나눠 줄 수 있는 양을 정확히 계산할 수 있다.

**2. 노드의 실제 CPU 사용률이 낮은데도 파드가 배치되지 않을 수 있는 이유는 무엇일까?**

> **정답 및 해설** · 실제 사용률이 낮아도 다른 파드가 이미 요청한 양이 많을 수 있다. `Allocatable`에서 기존 `Requests` 합계를 빼고 새 파드 한 개가 들어갈 수 있는지 본다.

**3. 지문의 `exact same requests`는 CPU와 메모리 숫자를 똑같이 쓰라는 의미일까?**

> **정답 및 해설** · 일반 컨테이너와 초기화 컨테이너 사이에서 **같은 종류의 자원끼리** 맞추라는 뜻이다. 예를 들어 앱이 `300m`과 `500Mi`를 요청한다면 초기화 컨테이너에도 `300m`과 `500Mi`를 쓴다.

## Part 8. 실전 훈련

### 훈련 1. 영어 단서에서 편집 순서 떠올리기

`temporarily scale ... to 0 replicas`와 `WordPress keeps 3 replicas`가 함께 나온다. 해설의 방법을 따른다면 같은 Deployment를 두 번 열어 각각 무엇을 바꿀까?

#### 정답 및 해설

```bash
kubectl edit deploy wordpress -n relative-fawn
```

첫 번째에는 `spec.replicas`를 `0`으로 바꾼다. 파드가 종료되면 `kubectl describe nodes`로 자원을 계산한다. 두 번째에는 각 컨테이너의 `requests`를 설정하고 `spec.replicas`를 `3`으로 복원한 뒤 저장한다.

### 훈련 2. 노드 출력에서 계산에 쓸 숫자 고르기

기존 WordPress 파드를 모두 내렸다. 아래 노드에서 여유량을 따로 확보하기 전, 추가로 요청할 수 있는 CPU와 메모리는 각각 얼마일까?

```text
Capacity:
  cpu:       2
  memory:    4096Mi
Allocatable:
  cpu:       1800m
  memory:    3600Mi

Allocated resources:
  Resource   Requests   Limits
  cpu        500m       1200m
  memory     900Mi      2400Mi
```

#### 정답 및 해설

| 자원 | 계산 | 남은 요청 가능량 |
| --- | --- | --- |
| CPU | `1800m − 500m` | **`1300m`** |
| 메모리 | `3600Mi − 900Mi` | **`2700Mi`** |

노드의 `Allocatable`에서 `Requests`를 뺀다. `Capacity`와 `Limits` 열은 이 계산에 사용하지 않는다.

### 훈련 3. 자원별로 여유를 남기고 나누기

앞 문제에서 CPU `1300m`과 메모리 `2700Mi`가 남았다. 이번 연습에서는 CPU `100m`과 메모리 `300Mi`를 여유로 남긴다. 앱 컨테이너가 하나씩 있는 파드 3개에 동일하게 배분할 `requests`를 작성해 보자.

#### 정답 및 해설

```yaml
resources:
  requests:
    cpu: 400m
    memory: 800Mi
```

CPU는 `(1300m − 100m) ÷ 3 = 400m`, 메모리는 `(2700Mi − 300Mi) ÷ 3 = 800Mi`다. CPU와 메모리를 각각 계산했으므로 이 연습의 메모리 값은 실습 해설과 다르다.

### 훈련 4. 앱의 요청량을 줄였는데도 배치가 안 되는 원인 찾기

한 노드에 남은 양은 CPU `1400m`, 메모리 `1500Mi`다. 다음과 같이 설정한 파드를 3개 만들려고 한다. 각 파드에는 일반 초기화 컨테이너 하나와 앱 컨테이너 하나가 있다. 어떤 자원이 부족하며 어느 항목을 고쳐야 할까?

| 컨테이너 | CPU 요청량 | 메모리 요청량 |
| --- | --- | --- |
| `containers`의 WordPress | `400m` | `400Mi` |
| `initContainers`의 준비 작업 | `400m` | `700Mi` |

#### 정답 및 해설

**초기화 컨테이너의 메모리 요청량이 크다.** 두 단계가 순서대로 실행되므로 자원별로 큰 값을 읽는다.

- CPU는 파드당 `400m`이다. 세 파드가 `1200m`을 요청하므로 `1400m` 안에 들어간다.
- 메모리는 파드당 `700Mi`다. 세 파드가 `2100Mi`를 요청하므로 `1500Mi`보다 `600Mi` 많다.

원문의 동일 요청량 조건에 따라 초기화 컨테이너의 `resources.requests.memory`도 `400Mi`로 맞춘다. 그러면 세 파드의 메모리 요청량은 `1200Mi`다.

### 훈련 5. 지문만 보고 풀기

> You must connection to the correct host.  
> Failure to do so may result in a zero score.

```text
[candidate@base] $ ssh cka0001
```

**TASK**

> A WordPress application with 3 replicas in the relative-fawn namespace consists of: cpu 1 memory 1024Mi
>
> Adjust all Pod resource requests as follows:
>
> - Divide node resources evenly across all 3 pods.
> - Give each Pod a fair share of CPU and memory.
> - Add enough overhead to keep the node stable.
>
> Use the exact same requests for both containers and init containers. You are not required to change any resource limits.
>
> It may help to temporarily scale the WordPress Deployment to 0 replicas while updating the resource requests.
>
> After updates, confirm:
>
> - WordPress keeps 3 replicas.
> - All Pods are running and ready.

#### 정답 및 해설

**① 대상 호스트에 접속하고 WordPress를 잠시 0개로 줄인다.**

```bash
ssh cka0001
kubectl edit deploy wordpress -n relative-fawn
```

```yaml
spec:
  replicas: 0
```

**② 기존 WordPress 파드가 사라진 뒤 노드의 요청량을 계산한다.**

```bash
kubectl get pod -n relative-fawn
kubectl describe nodes
```

CPU와 메모리 각각에 대해 `(Allocatable − 기존 Requests − 여유량) ÷ 3`을 계산한다. 해설의 `400m`과 `400Mi`를 적용하려면 최소한 세 파드 합계인 `1200m`과 `1200Mi`가 들어가고 추가 여유도 있어야 한다.

**③ 기존 요청량을 조정하고 복제본 수를 3으로 되돌린다.**

```bash
kubectl edit -n relative-fawn deploy wordpress
```

해설 기준 수정 결과의 핵심 부분이다.

```yaml
spec:
  replicas: 3
  template:
    spec:
      containers:
        - name: wordpress
          resources:
            requests:
              cpu: 400m
              memory: 400Mi
```

기존 `limits`는 유지한다. `initContainers`가 있다면 각 초기화 컨테이너의 `requests`에도 두 값을 똑같이 넣는다.

**④ 세 파드의 실행 상태와 노드 여유량을 확인한다.**

```bash
kubectl get -n relative-fawn pod
kubectl describe nodes
```

WordPress 파드 3개가 모두 `Running`이고 준비된 컨테이너 수가 전체와 일치하는지 본다. 노드에 배정된 CPU와 메모리 요청량도 다시 확인한다.

## Part 9. 최종 복습

> #### 지문에서 떠올릴 세 가지
>
> - **`evenly`** · CPU와 메모리를 따로 계산해 파드 3개에 같은 몫을 준다.
> - **`overhead`** · 노드에 남길 여유를 먼저 빼고 나눈다.
> - **`exact same requests`** · 일반 컨테이너와 기존 초기화 컨테이너의 요청량을 일치시킨다.

- [ ] `relative-fawn`의 `wordpress` Deployment를 편집했다.
- [ ] 기존 WordPress 파드가 종료된 뒤 `Allocatable`과 `Requests`를 읽었다.
- [ ] 파드 3개를 배치한 뒤에도 CPU와 메모리에 여유가 남도록 계산했다.
- [ ] 일반 컨테이너와 기존 초기화 컨테이너의 `requests`를 맞추고 `limits`는 유지했다.
- [ ] `spec.replicas`를 `3`으로 복원했다.
- [ ] WordPress 파드 3개가 모두 `Running`이고 준비를 마쳤다.

**한 문장 복습** · 노드의 할당 가능량에서 기존 요청량과 여유량을 뺀 뒤 세 파드에 나누고, 초기화 컨테이너까지 같은 요청량으로 맞춘다.
