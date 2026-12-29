---
title: "[CKA] HPA"
description: "HPA 문제 해설"
pubDate: "2026-12-28"
slug: "cka-hpa"
topic: "cloud-native/kubernetes/cka"
category: "CKA"
tags: []
draft: false
---

# CKA 실전 2-1 | HPA로 Apache 파드를 1~4개로 자동 조절하기

CPU 사용률 50%, 최소 1개, 최대 4개. 이 세 조건을 넣어 HPA를 만들었더니 터미널에 `autoscaled`가 떴다. 이제 다음 문제로 넘어가도 될까?

지문의 마지막 줄에 **30초**가 남아 있다. 앞의 세 숫자는 HPA를 만들 때 입력한다. 마지막 숫자는 파드를 줄일 때 적용할 규칙이므로 생성한 HPA를 열어 추가한다.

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

**Quick Reference** · [HPA Walkthrough](https://kubernetes.io/docs/tasks/run-application/horizontal-pod-autoscale-walkthrough/) · [HPA](https://kubernetes.io/docs/concepts/workloads/autoscaling/horizontal-pod-autoscale/) · [Deployment](https://kubernetes.io/docs/concepts/workloads/controllers/deployment/)

> You must connection to the correct host.  
> Failure to do so may result in a zero score.

```text
[candidate@base] $ ssh cka0001
```

**TASK**

> Create a new HorizontalPodAutoscaler (HPA) named **apache-server** in the **autoscale namespace**. This HPA must target the existing Deployment called **apache-server** in the **autoscale namespace**.
>
> - Set the HPA to target for **50% CPU** usage per pod.
> - Configure hpa to have at **min 1 Pod and no more than 4 Pods[max]**.
> - Also, we have to set the downscale stabilization window to **30 seconds**.

### 무엇을 만들고 무엇을 그대로 쓸까?

`new`와 `existing`에 각각 밑줄을 그어 보자. 둘 다 `apache-server`라는 이름을 쓰므로 바로 앞에 나온 리소스 종류를 함께 읽어야 한다.

> #### 같은 이름, 서로 다른 두 역할
>
> - **새로 만들 대상** `HPA/apache-server`에 자동 조절 규칙을 저장한다.
> - **이미 있는 대상** `Deployment/apache-server`가 관리하는 파드 수를 조절한다.
> - **작업할 범위** 두 리소스 모두 `autoscale` 네임스페이스에 속한다.

| 지문의 단서 | 설정할 값 |
|---|---|
| `50% CPU usage per pod` | 평균 CPU 사용률 목표 **50%** |
| `min 1 Pod` | 최소 **1개** |
| `no more than 4 Pods` | 최대 **4개** |
| `downscale stabilization window` | 축소 안정화 시간 **30초** |

**완료 기준**은 기존 Deployment를 가리키는 HPA에 네 숫자가 올바른 자리로 들어가는 것이다. 현재 파드가 반드시 4개여야 한다는 조건은 없다.

## Part 2. 핵심 개념

### HPA가 바꾸는 것은 파드 수다

**HPA(HorizontalPodAutoscaler)** 는 CPU 사용률 같은 측정값을 바탕으로 애플리케이션을 실행할 파드 수를 자동으로 조절하는 쿠버네티스 리소스다. 같은 일을 하는 파드의 개수를 늘리거나 줄이는 방식을 수평 확장이라고 한다.

**파드(Pod)** 는 컨테이너를 실행하는 단위다. **Deployment**는 지정된 개수만큼 파드가 실행되도록 관리한다. HPA는 그 개수를 부하에 맞춰 조절한다.

> #### 파드가 늘어나는 과정
>
> - **① 측정** Apache 파드들의 CPU 사용률을 확인한다.
> - **② 판단** HPA가 목표 사용률 50%를 기준으로 필요한 파드 수를 계산한다.
> - **③ 반영** HPA가 Deployment에 원하는 개수를 지정하면 그에 맞춰 파드가 늘어난다.

예를 들어 현재 파드가 2개이고 HPA가 3개를 권장했다면 다음과 같이 바뀐다. 네 칸은 이 문제에서 허용하는 최대 파드 수를 나타낸다.

```text
변경 전   ■ ■ □ □   2개
변경 후   ■ ■ ■ □   3개
상한      ■ ■ ■ ■   4개
```

`--max=4`는 늘릴 수 있는 상한이다. 지금 당장 4개를 실행하라는 명령은 아니다.

### CPU 50%는 무엇의 절반일까?

분모는 **CPU 요청량(request)** 이다. 파드가 실행되는 데 필요하다고 미리 지정한 CPU 양을 뜻한다. `1000m`은 CPU 1개에 해당하므로 `200m`은 CPU 0.2개다.

두 파드가 각각 `200m`을 요청했다고 하자. 아래 막대 한 칸은 요청량의 10%다.

> #### 한 파드가 70%를 사용해도 평균은 50%
>
> | 구분 | CPU 사용량과 요청량 대비 비율 |
> | --- | --- |
> | 파드 A | `███░░░░░░░` 30% · 60m |
> | 파드 B | `███████░░░` 70% · 140m |
> | 평균 | `█████░░░░░` **50%** · 100m |

두 파드의 요청량이 같으므로 `(30% + 70%) ÷ 2 = 50%`다. 파드 B 하나만 보면 목표를 넘었지만 전체 평균은 이미 목표에 도달했다. 이 예시에서는 파드 수를 늘릴 필요가 없다. [HPA 공식 실습의 CPU 예시](https://kubernetes.io/docs/tasks/run-application/horizontal-pod-autoscale-walkthrough/)

### 축소 안정화 시간 30초는 어떻게 작동할까?

부하가 잠깐 떨어질 때마다 파드를 없애면, 바로 다시 요청이 몰렸을 때 새 파드를 띄워야 한다. 이때 급격한 축소를 줄이기 위해 **축소 안정화 시간**을 둔다.

현재 파드가 4개라고 하자. HPA가 최근 30초 동안 계산한 **권장 파드 수**를 보면 왜 곧바로 2개로 줄이지 않는지 알 수 있다.

**지금은 2개면 충분한데 왜 4개를 유지할까?**

```mermaid
flowchart TD
    A["20초 전
4개 권장"]:::cfg --> D["최근 30초의 최댓값"]:::op
    B["10초 전
2개 권장"]:::base --> D
    C["지금
2개 권장"]:::base --> D
    D --> E["이번 판단은 4개 유지"]:::ok
    classDef op fill:#e0edff,stroke:#3674ce,color:#103e82,stroke-width:1.5px
    classDef cfg fill:#eee9ff,stroke:#8761d6,color:#4a2686,stroke-width:1.5px
    classDef ok fill:#dcf8ee,stroke:#149174,color:#075b49,stroke-width:1.5px
    classDef base fill:#edf2f8,stroke:#718399,color:#24374e,stroke-width:1.5px
```

위쪽 세 칸은 각 시점의 권장값이다. HPA가 축소를 판단할 때는 이 예시의 세 값 중 가장 큰 4개를 기준으로 삼는다.

시간이 지나 4개를 권장한 기록이 범위 밖으로 빠지고 최근 권장값이 모두 2개라면 축소할 수 있다. **30초는 과거 기록을 살펴보는 범위**다. 30초마다 파드를 줄이거나 정확히 30초 뒤에 2개가 된다는 의미는 아니다. [Stabilization window](https://kubernetes.io/docs/concepts/workloads/autoscaling/horizontal-pod-autoscale/)

## Part 3. 명령어와 YAML 읽기

### 생성 명령에 들어갈 세 숫자

```bash
kubectl autoscale deployment apache-server -n autoscale --cpu=50% --min=1 --max=4
```

이 명령에는 `autoscale`이 두 번 나온다. 앞의 `autoscale`은 **동작**, `-n` 뒤의 `autoscale`은 **네임스페이스 이름**이다.

| 구성 요소 | 역할 | 이 문제에서의 판단 |
|---|---|---|
| `kubectl autoscale` | 대상에 연결할 HPA를 생성한다. | 기존 Deployment를 지정한다. |
| `deployment apache-server` | 조절할 종류와 이름을 지정한다. | 지문의 `existing Deployment`에 해당한다. |
| `-n autoscale` | 작업할 네임스페이스를 선택한다. | 생략하면 현재 접속 설정의 기본 범위를 사용하므로 명시한다. |
| `--cpu=50%` | 요청량 대비 평균 CPU 사용률을 지정한다. | `%`까지 써야 비율이 된다. |
| `--min=1` | 최소 파드 수를 지정한다. | 기본값도 1이지만 조건이 눈에 보이게 적는다. |
| `--max=4` | 최대 파드 수를 지정한다. | 생성 명령의 필수 옵션이다. |

**HPA 이름은 어디에 넣었을까?** `--name`을 생략하면 대상 리소스의 이름을 사용한다. 따라서 여기서는 HPA 이름도 `apache-server`가 된다. [시험 버전의 kubectl autoscale 옵션](https://v1-37.docs.kubernetes.io/docs/reference/kubectl/generated/kubectl_autoscale/)

### 네 번째 숫자는 YAML에 넣는다

```bash
kubectl edit hpa apache-server -n autoscale
```

`edit`는 이미 만들어진 리소스를 편집기로 연다. 이제 수정할 대상은 HPA이므로 종류를 `hpa`로 쓴다.

```yaml
spec:
  behavior:
    scaleDown:
      stabilizationWindowSeconds: 30
```

이 예시는 **필드 위치**를 보여 준다. 이미 있는 `spec:` 아래에 `behavior:`부터 세 줄을 추가한다. 같은 필드가 있다면 그 값을 수정한다.

- `spec`은 HPA가 따라야 할 설정이다.
- `behavior`는 파드 수를 변경할 때 적용할 규칙이다.
- `scaleDown`은 그중 파드 수를 줄일 때의 규칙이다.
- `stabilizationWindowSeconds`는 초 단위의 정수다. `30s` 대신 `30`을 쓴다.

## Part 4. 문제 해결 전략

### 숫자 네 개를 두 곳에 나눠 넣기

지문에서 `50%`, `1`, `4`, `30 seconds`를 표시한 뒤 숫자마다 입력할 자리를 정한다.

> #### 생성할 때 세 개, 편집할 때 한 개
>
> | 조건 | 입력할 곳 |
> | --- | --- |
> | CPU 50% | `--cpu=50%` |
> | 최소 1개 | `--min=1` |
> | 최대 4개 | `--max=4` |
> | 축소 30초 | `scaleDown` 아래 `stabilizationWindowSeconds`에 **30** |

**명령을 치기 전에 말로 풀어 보자.** “기존 Deployment를 대상으로 HPA를 만든다. 생성 결과에서 세 숫자를 확인한 다음 HPA를 열어 축소 규칙을 넣는다.”

이렇게 나누면 `autoscaled`가 뜬 직후에 무엇이 남았는지 알 수 있다. 같은 생성 명령을 반복할 필요 없이 `kubectl edit hpa`로 이어 간다.

## Part 5. 공식 문서 탐색

문제의 Quick Reference에서 **HPA Walkthrough**와 **HPA**를 구분해 사용한다. 첫 번째는 명령 예시, 두 번째는 축소 설정을 찾을 때 유용하다.

| 막힌 지점 | 열 문서 | 페이지에서 찾을 영어 |
|---|---|---|
| HPA를 어떻게 만들지 모르겠다 | [HPA Walkthrough](https://kubernetes.io/docs/tasks/run-application/horizontal-pod-autoscale-walkthrough/) | `Create the HorizontalPodAutoscaler` |
| CPU 목표에 퍼센트가 필요한지 헷갈린다 | [kubectl autoscale](https://kubernetes.io/docs/reference/kubectl/generated/kubectl_autoscale/) | `--cpu` |
| 30초를 어디에 넣는지 모르겠다 | [Horizontal Pod Autoscaling](https://kubernetes.io/docs/concepts/workloads/autoscaling/horizontal-pod-autoscale/) | `Stabilization window` 또는 `stabilizationWindowSeconds` |

**문서 적용 연습** · 두 문서의 예시를 이 문제에 맞게 바꾸려면 어느 부분을 고쳐야 할까?

> **정답 및 해설**
>
> - **생성 명령** · 대상 이름 `php-apache`를 `apache-server`로, 상한 `--max=10`을 `--max=4`로 바꾸고 `-n autoscale`을 붙인다.
> - **축소 규칙** · `scaleDown` 아래의 `stabilizationWindowSeconds: 300`을 `stabilizationWindowSeconds: 30`으로 바꾼다.

시험 중에는 시험용 브라우저에서 Quick Reference나 [Kubernetes 문서](https://kubernetes.io/docs/)의 자체 검색을 사용한다. 외부 검색 결과는 열지 않는다. [Linux Foundation 허용 자료](https://docs.linuxfoundation.org/tc-docs/certification/certification-resources-allowed)

> 2026년 12월 28일 확인 기준으로 [CKA 시험 환경](https://docs.linuxfoundation.org/tc-docs/certification/faq-cka-ckad-cks)은 v1.37, [Kubernetes 최신 릴리스](https://kubernetes.io/releases/)는 v1.38.0이다. 이 문제는 [CKA 커리큘럼](https://github.com/cncf/curriculum/blob/main/cka/README.md)의 Workloads & Scheduling 영역에 있는 워크로드 자동 확장에 해당한다.

## Part 6. 실전 풀이

먼저 `base`에서 문제에 지정된 호스트로 접속한다. 터미널에 `candidate@cka0001`이 보이면 아래 네 단계를 진행한다.

```bash
ssh cka0001
```

### 1단계. 기본 명령어로 HPA 생성

```bash
kubectl autoscale deployment apache-server -n autoscale --cpu=50% --min=1 --max=4
```

`horizontalpodautoscaler.autoscaling/apache-server autoscaled`와 비슷한 메시지가 나오면 생성에 성공한 것이다.

> #### CPU 옵션 변경 · 강의 자료 2026.11.03 업데이트
>
> | 구분 | CPU 목표 50%를 쓰는 방법 |
> | --- | --- |
> | 이전 예시 | `--cpu-percent=50` |
> | 이번 풀이 | **`--cpu=50%`** |

새 표기에서 `%`를 빼면 CPU 사용량으로 해석된다. 이 문제는 사용률이 목표이므로 숫자 뒤에 `%`까지 적는다. [kubectl v1.37 옵션 설명](https://v1-37.docs.kubernetes.io/docs/reference/kubectl/generated/kubectl_autoscale/)

### 2단계. HPA 생성 확인

```bash
kubectl get hpa -n autoscale
```

`get hpa`는 HPA 목록을 조회한다. `apache-server` 행을 찾고 다음 항목을 확인한다. 현재 CPU 사용률과 파드 수는 실습 환경마다 다르다.

| 확인할 열 | 기대하는 값 |
|---|---|
| `NAME` | `apache-server` |
| `REFERENCE` | `Deployment/apache-server`를 가리킴 |
| `TARGETS` 또는 `TARGET` | CPU 목표가 `50%` |
| `MINPODS` | `1` |
| `MAXPODS` | `4` |

예를 들어 `cpu: 12%/50%`라면 왼쪽 12%가 현재 사용률, 오른쪽 50%가 설정한 목표다. **오른쪽 값**을 확인한다.

### 3단계. 축소 안정화 시간 30초 추가

```bash
kubectl edit hpa apache-server -n autoscale
```

편집기에서 `apiVersion: autoscaling/v2`와 기존 `spec:`을 찾는다. `spec:` 바로 아래에 다음 **세 줄만** 추가한다. `behavior`가 이미 있으면 그 아래에서 필요한 항목만 추가하거나 수정한다. `behavior:`는 `minReplicas:`, `maxReplicas:`와 같은 깊이에 놓인다.

```yaml
  behavior:
    scaleDown:
      stabilizationWindowSeconds: 30
```

앞의 공백도 YAML의 일부다. `behavior:` 앞에는 공백 2개, `scaleDown:` 앞에는 4개, `stabilizationWindowSeconds:` 앞에는 6개가 들어간다.

**편집 후 모양**은 다음과 같다. 아래 예시는 기존 필드와의 위치를 대조하기 위한 것이다. `spec:`을 두 번 쓰거나 기존 `metrics`와 `scaleTargetRef`를 지우지 않는다.

```yaml
spec:
  behavior:
    scaleDown:
      stabilizationWindowSeconds: 30
  minReplicas: 1
  maxReplicas: 4
  scaleTargetRef:
    apiVersion: apps/v1
    kind: Deployment
    name: apache-server
  metrics:
    - type: Resource
      resource:
        name: cpu
        target:
          type: Utilization
          averageUtilization: 50
```

`scaleTargetRef`는 조절 대상이고 `metrics`는 측정 기준이다. 생성 명령에서 쓴 `--cpu=50%`가 YAML에서는 `averageUtilization: 50`으로 들어간다. `averageUtilization`과 `stabilizationWindowSeconds`는 정수 필드이므로 단위를 붙이지 않는다.

vi 편집기라면 Esc를 누르고 `:wq`와 Enter로 저장한다. `edited` 메시지를 확인한다. HPA 설정을 저장하면 별도의 Deployment 재시작은 필요 없다.

### 4단계. 적용 확인

```bash
kubectl get hpa -n autoscale
```

같은 HPA가 기존 Deployment를 가리키고 CPU 목표와 파드 수 범위가 유지됐는지 확인한다. 2단계와 출력이 같아도 괜찮다. 기본 표에는 축소 안정화 시간이 표시되지 않는다.

### 알아두면 좋은 내용

> #### 확인하려는 값에 따라 출력 방식 고르기
>
> - **기본 표** `50%`, `1`, `4`와 대상 Deployment를 확인한다.
> - **YAML 출력** `scaleDown` 아래에 `30`이 저장됐는지 확인한다.

30초까지 직접 확인하고 싶을 때만 `-o yaml`을 붙여 HPA 한 개의 전체 설정을 조회한다.

```bash
kubectl get hpa apache-server -n autoscale -o yaml
```

`spec → behavior → scaleDown → stabilizationWindowSeconds`를 따라가서 `30`을 확인한다. [HPA v2 필드 설명](https://kubernetes.io/docs/reference/kubernetes-api/autoscaling/horizontal-pod-autoscaler-v2/)

현재 CPU 값이 아직 보이지 않으면 잠시 후 다시 조회한다. 계속 측정되지 않는다면 CPU 사용량을 제공하는 Metrics Server와 대상의 CPU 요청량을 확인할 수 있다. 이 문제에서 새로 설치하거나 변경하라고 지정한 항목은 아니다. [HPA 실습 전제 조건](https://kubernetes.io/docs/tasks/run-application/horizontal-pod-autoscale-walkthrough/)

## Part 7. 능동적 복습

질문을 읽고 한 문장으로 답한 뒤 바로 아래 해설과 비교해 보자.

**복습 1.** `apache-server`라는 이름이 같은데 생성 명령에는 왜 `deployment`, 편집 명령에는 왜 `hpa`를 쓸까?

> **정답 및 해설**
>
> `autoscale` 뒤에는 조절 대상인 기존 Deployment를 쓴다. 안정화 규칙은 생성한 HPA가 보관하므로 `edit` 뒤에는 HPA를 쓴다.

**복습 2.** CPU 요청량이 각각 `200m`인 파드 두 개가 `60m`과 `140m`을 쓴다. 평균 사용률은 얼마일까?

> **정답 및 해설**
>
> 각각 30%와 70%다. 요청량이 같은 두 파드의 평균은 50%다.

**복습 3.** 최근 30초에 권장 파드 수가 4개, 2개, 2개였다. 현재 4개라면 왜 바로 2개로 줄이지 않을까?

> **정답 및 해설**
>
> 축소할 때 최근 30초의 권장값 중 가장 큰 4개를 고려한다. 잠깐 부하가 줄었다고 파드를 즉시 없애지 않는다.

## Part 8. 실전 훈련

처음에는 1번부터 한 단계씩 연습한다. 각 문제를 먼저 풀고 바로 아래 정답과 비교한다. 복습할 때는 5번부터 풀어 보고 막힌 단계만 다시 연습한다.

### 훈련 1. 새로 만들 대상 구분하기

> Create a new HorizontalPodAutoscaler (HPA) named apache-server in the autoscale namespace. This HPA must target the existing Deployment called apache-server in the autoscale namespace.

다음 세 자리에 지문의 단어를 넣어 보자.

```text
새로 만들 리소스의 종류와 이름  __________ / __________
기존 리소스의 종류와 이름       __________ / __________
작업할 네임스페이스             __________
```

#### 정답 및 해설

```text
새로 만들 대상   HPA        / apache-server
이미 있는 대상   Deployment / apache-server
네임스페이스     autoscale
```

`new`와 `existing`이 각각 어떤 리소스 앞에 붙는지 찾는다. 이름이 같다는 이유로 Deployment를 다시 만들지 않는다.

---

### 훈련 2. 조건을 생성 명령으로 바꾸기

CPU 목표는 50%, 최소 파드 수는 1개, 최대 파드 수는 4개다. 각 숫자에 맞는 옵션을 떠올려 명령 한 줄을 완성한다.

```text
kubectl ________ deployment apache-server -n ________ --___=___ --___=_ --___=_
```

#### 정답 및 해설

```bash
kubectl autoscale deployment apache-server -n autoscale --cpu=50% --min=1 --max=4
```

앞의 `autoscale`은 HPA 생성 동작이고 뒤의 `autoscale`은 작업 범위다. CPU는 비율이므로 `%`가 필요하다. `--max=4`는 파드 수의 상한이다.

---

### 훈련 3. 생성 직후 남은 조건 찾기

HPA가 생성됐다. 조회 결과에는 `Deployment/apache-server`, `50%`, `1`, `4`가 보인다. 지문의 마지막 줄은 다음과 같다.

> Also, we have to set the downscale stabilization window to 30 seconds.

무엇이 남았을까? **편집할 리소스와 편집기 여는 명령**을 적어 보자.

#### 정답 및 해설

```bash
kubectl edit hpa apache-server -n autoscale
```

생성 명령에는 축소 안정화 시간을 넣지 않았다. HPA에 남은 규칙을 추가한다. 여기서 `edit deployment`를 입력했다면 `behavior`를 어느 리소스에 저장하는지 다시 생각해 보자.

---

### 훈련 4. 기존 YAML에 세 줄 넣기

`spec:` 아래에 `maxReplicas: 4`와 `minReplicas: 1`이 이미 있다. 기존 두 줄은 보존하고 축소 안정화 시간 30초를 설정해 보자.

```yaml
spec:
  maxReplicas: 4
  minReplicas: 1
```

직접 쓴 다음 `scaleDown`을 어느 필드 아래에 놓았는지, 숫자에 단위를 붙였는지 확인한다.

#### 정답 및 해설

```yaml
spec:
  behavior:
    scaleDown:
      stabilizationWindowSeconds: 30
  maxReplicas: 4
  minReplicas: 1
```

`behavior`는 `maxReplicas`와 같은 깊이에 둔다. `downscale`은 필드 이름으로 `scaleDown`이 된다. `Seconds`가 이미 단위를 나타내므로 값은 정수 `30`이다.

---

### 훈련 5. 지문만 보고 풀기

`cka0001`에 접속해 있다고 가정한다.

> Create a new HorizontalPodAutoscaler (HPA) named apache-server in the autoscale namespace. This HPA must target the existing Deployment called apache-server in the autoscale namespace.
>
> - Set the HPA to target for 50% CPU usage per pod.
> - Configure hpa to have at min 1 Pod and no more than 4 Pods[max].
> - Also, we have to set the downscale stabilization window to 30 seconds.

먼저 메모장에 **직접 입력할 명령과 편집기에서 추가할 내용**을 순서대로 작성한다. 마지막에 지문의 숫자 네 개가 각각 어디에 반영됐는지 짚어 본다.

#### 정답 및 해설

**터미널에서 생성하고 확인한 뒤 편집기를 연다.**

```bash
kubectl autoscale deployment apache-server -n autoscale --cpu=50% --min=1 --max=4
kubectl get hpa -n autoscale
kubectl edit hpa apache-server -n autoscale
```

**편집기에서 기존 `spec:` 아래에 세 줄을 추가하고 저장한다.**

```yaml
  behavior:
    scaleDown:
      stabilizationWindowSeconds: 30
```

**터미널에서 적용 후 상태를 확인한다.**

```bash
kubectl get hpa -n autoscale
```

| 막힌 지점 | 다시 할 연습 |
|---|---|
| 새로 만들 대상과 기존 대상을 혼동했다 | [1번](#훈련-1-새로-만들-대상-구분하기)에서 `new`와 `existing`을 찾는다. |
| 숫자는 기억했지만 옵션을 쓰지 못했다 | [2번](#훈련-2-조건을-생성-명령으로-바꾸기)에서 생성 명령을 작성한다. |
| HPA 생성 후 풀이를 끝냈다 | [3번](#훈련-3-생성-직후-남은-조건-찾기)에서 남은 한 문장을 읽는다. |
| 30초를 어디에 넣을지 몰랐다 | [4번](#훈련-4-기존-yaml에-세-줄-넣기)에서 들여쓰기까지 다시 쓴다. |

[지문만 보고 다시 풀기](#훈련-5-지문만-보고-풀기)

## Part 9. 최종 복습

- [ ] `cka0001`에서 `-n autoscale`로 작업했는가?
- [ ] HPA 이름이 `apache-server`이고 대상도 `Deployment/apache-server`인가?
- [ ] `--cpu=50% --min=1 --max=4`를 지정했는가?
- [ ] `spec.behavior.scaleDown.stabilizationWindowSeconds`가 `30`인가?
- [ ] 생성과 편집이 모두 성공했으며 지문의 네 조건이 빠짐없이 남아 있는가?

**한 문장으로 기억하기** · CPU 목표와 파드 수 범위는 `autoscale`로 만들고, 축소 안정화 시간은 `edit hpa`로 추가한다.
