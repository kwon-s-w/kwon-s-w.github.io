---
title: "[CKA] StorageClass"
description: "StorageClass 문제 해설"
pubDate: "2026-12-28"
slug: "cka-storageclass"
topic: "cloud-native/kubernetes/cka"
category: "CKA"
tags: []
draft: false
---

# CKA 실전 3-2 | low-latency를 기본 StorageClass로 설정하기

지난 MariaDB 복구 문제에서는 PVC에 `storageClassName: local-path`를 직접 적었다. 그럼 PVC를 만드는 사람이 이 항목을 아예 생략하면 어떤 StorageClass를 사용할까?

이번에는 클러스터가 그때 선택할 **기본 StorageClass**를 지정한다. 지문에서 작업 순서를 알려 주는 표현은 **newly created**다. 먼저 `low-latency`를 만들고, 그다음 방금 만든 리소스에 기본 표시를 붙인다.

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

**Quick Reference** · [Storageclass](https://kubernetes.io/docs/concepts/storage/storage-classes/) · [Volume](https://kubernetes.io/docs/concepts/storage/volumes/) · [Persistent-Volumes](https://kubernetes.io/docs/concepts/storage/persistent-volumes/)

> You must connection to the correct host.  
> Failure to do so may result in a zero score.

```text
[candidate@base] $ ssh cka0001
```

**TASK**

> - Create a new **StorageClass named low-latency** that uses the existing **provisioner rancher.io/local-path**.
> - Set the **VolumeBindingMode** to **WaitForFirstConsumer**. (Mandatory or the score will be reduced.)
> - Make the newly created StorageClass (low-latency) the **default StorageClass** in the cluster.
> - **Do NOT modify** any existing Deployments or PersistentVolumeClaims. (If modified, the score will be reduced)

### 지문을 작업 순서로 바꾸기

> #### 세 동사로 읽는 문제
>
> - **Create** · 기존 프로비저너 `rancher.io/local-path`를 사용하는 `low-latency`를 만든다.
> - **Set** · 생성할 때 `volumeBindingMode`에 `WaitForFirstConsumer`를 넣는다.
> - **Make** · 생성된 `low-latency`를 클러스터의 기본 StorageClass로 지정한다.

**2026년 5월 15일 풀이 업데이트** · 생성 YAML에는 리소스 종류를 나타내는 `apiVersion`과 `kind` 외에 `metadata.name`, `provisioner`, `volumeBindingMode` 세 값만 지정한다. 기본 클래스 표시는 생성이 끝난 뒤 `kubectl patch`로 추가한다.

원문에서 감점을 명시한 부분은 두 곳이다. **`WaitForFirstConsumer`를 반드시 지정**하고, **기존 Deployment와 PVC는 수정하지 않는다.** 첫 줄의 SSH 접속 안내도 놓치지 말자.

## Part 2. 핵심 개념

### PVC가 StorageClass를 선택하는 과정

PVC는 애플리케이션이 필요한 저장 공간을 요청하는 리소스다. StorageClass는 그 요청을 받아 **누가 저장소를 만들고, 언제 연결할지** 정한다. 저장소를 실제로 만들어 주는 구성 요소를 프로비저너(provisioner)라고 한다.

`low-latency`가 유일한 기본 클래스라고 가정하고, 새 PVC의 `storageClassName`을 어떻게 쓰느냐에 따라 결과가 어떻게 달라지는지 보자.

```mermaid
flowchart LR
    A["새 PVC"]:::op -->|이름 지정| B["지정한 클래스
local-path"]:::base
    A -->|필드 생략| C["기본 클래스
low-latency"]:::ok
    A -->|빈 문자열| D["클래스 없이 요청"]:::cfg
    classDef op fill:#e0edff,stroke:#3674ce,color:#103e82,stroke-width:1.5px
    classDef cfg fill:#eee9ff,stroke:#8761d6,color:#4a2686,stroke-width:1.5px
    classDef ok fill:#dcf8ee,stroke:#149174,color:#075b49,stroke-width:1.5px
    classDef base fill:#edf2f8,stroke:#718399,color:#24374e,stroke-width:1.5px
```

필드를 생략했을 때 클러스터가 선택한 클래스 이름은 **`low-latency`**다. `rancher.io/local-path`는 그 클래스가 사용할 프로비저너의 식별자다.

> #### 이름처럼 보이는 두 값
>
> | 지문에서 찾은 값 | 어디에 쓰일까? |
> | --- | --- |
> | `rancher.io/local-path` | 저장소를 만들 담당자이므로 `provisioner`에 쓴다. |
> | **`low-latency`** | **리소스 이름이므로 `metadata.name`과 `patch` 대상에 쓴다.** |

### WaitForFirstConsumer는 무엇을 기다릴까?

여기서 `Consumer`는 PVC를 사용하는 파드다. 예를 들어 노드에 연결된 로컬 저장소를 쓴다면, 파드가 어느 노드에서 실행될 수 있는지 알아야 그에 맞는 저장소를 준비할 수 있다.

> #### PVC를 만든 뒤 저장소를 준비하는 시점
>
> - **Immediate** · PVC가 만들어지면 곧바로 볼륨 생성 또는 연결을 시작한다. `volumeBindingMode`를 생략하면 이 값이 적용된다.
> - **WaitForFirstConsumer** · PVC를 사용할 파드가 생겨 스케줄러가 배치할 노드를 결정하는 과정에서 볼륨을 생성하거나 연결한다.

```mermaid
flowchart TD
    A["PVC의 클래스 결정"]:::op --> B["Immediate"]:::base
    A --> C["WaitForFirstConsumer"]:::cfg
    B --> D["바로 볼륨 준비 시작"]:::ok
    C --> E["사용할 파드 대기"]:::check
    E --> F["배치 조건에 맞게
볼륨 준비"]:::ok
    classDef op fill:#e0edff,stroke:#3674ce,color:#103e82,stroke-width:1.5px
    classDef cfg fill:#eee9ff,stroke:#8761d6,color:#4a2686,stroke-width:1.5px
    classDef ok fill:#dcf8ee,stroke:#149174,color:#075b49,stroke-width:1.5px
    classDef check fill:#fff1cc,stroke:#cc8118,color:#82410c,stroke-width:1.5px
    classDef base fill:#edf2f8,stroke:#718399,color:#24374e,stroke-width:1.5px
```

**기본 클래스 지정은 어떤 클래스를 쓸지**, **바인딩 모드는 언제 저장소를 연결할지** 결정한다. `WaitForFirstConsumer`를 설정해도 StorageClass 자체는 바로 생성된다. 이 문제에서는 파드가 뜰 때까지 기다릴 필요가 없다. [Kubernetes의 볼륨 바인딩 모드 설명](https://kubernetes.io/docs/concepts/storage/storage-classes/#volume-binding-mode)

### 알아두면 좋은 내용 · 생략과 빈 문자열의 차이

PVC에서 `storageClassName` 필드를 생략하면 기본 클래스가 선택될 수 있다. `storageClassName: ""`처럼 빈 문자열을 명시하면 클래스가 없는 볼륨을 요청하므로 기본 클래스를 사용하지 않는다. [기본 StorageClass 선택 규칙](https://kubernetes.io/docs/concepts/storage/storage-classes/#default-storageclass)

## Part 3. 명령어와 YAML 읽기

### 생성할 때 세 값을 어디에 넣을까?

```yaml
apiVersion: storage.k8s.io/v1
kind: StorageClass
metadata:
  name: low-latency
provisioner: rancher.io/local-path
volumeBindingMode: WaitForFirstConsumer
```

앞선 PVC 문제에서는 `spec` 아래에 용량과 접근 모드를 적었다. StorageClass에서는 **`provisioner`와 `volumeBindingMode`를 `kind`와 같은 깊이**에 적는다. [StorageClass v1 필드 구조](https://kubernetes.io/docs/reference/kubernetes-api/storage/storage-class-v1/)

| YAML 필드 | 지문에서 찾을 단서 | 작성할 때 주의할 점 |
| --- | --- | --- |
| `apiVersion`, `kind` | `StorageClass` | API 그룹까지 포함해 `storage.k8s.io/v1`을 쓴다. |
| `metadata.name` | `named low-latency` | `name`만 `metadata` 아래로 들여쓴다. |
| `provisioner` | `existing provisioner` | `rancher.io/`까지 포함해 그대로 옮긴다. |
| `volumeBindingMode` | `VolumeBindingMode` | YAML 키는 소문자 `v`로 시작하고 값은 대문자 `W`로 시작한다. |

StorageClass는 클러스터 전체에 적용되는 리소스다. YAML에 `metadata.namespace`를 넣거나 명령에 `-n`을 붙일 필요가 없다.

### apply로 만들고 patch로 기본 표시 붙이기

```bash
kubectl patch storageclass low-latency -p '{"metadata": {"annotations":{"storageclass.kubernetes.io/is-default-class":"true"}}}'
```

> #### patch 명령을 왼쪽부터 읽는 법
>
> - **무엇을 바꿀까?** · `patch storageclass low-latency`로 방금 만든 리소스를 지정한다.
> - **어디를 바꿀까?** · `-p` 뒤에 보낸 JSON에서 `metadata` 안의 `annotations`를 찾는다.
> - **무슨 값을 넣을까?** · `storageclass.kubernetes.io/is-default-class`에 문자열 `"true"`를 넣는다.

어노테이션(annotation)은 리소스에 덧붙이는 키와 값이다. 여기서는 Kubernetes가 정한 키로 기본 클래스를 표시한다. 긴 JSON을 YAML로 펼쳐 보면 어느 위치에 값이 추가되는지 보인다.

```yaml
metadata:
  annotations:
    storageclass.kubernetes.io/is-default-class: "true"
```

위 세 줄은 **패치가 끝난 뒤 보일 부분**이다. 셸에서 JSON 전체는 작은따옴표로 감싸고, JSON 안의 키와 값은 큰따옴표로 감싼다. 어노테이션 값은 문자열이므로 `"true"`의 큰따옴표를 유지한다. [kubectl patch 사용법](https://kubernetes.io/docs/reference/kubectl/generated/kubectl_patch/)

### 나머지 명령어의 기호 읽기

| 구문 | 의미 |
| --- | --- |
| `kubectl apply -f -` | `-f`로 적용할 내용을 지정한다. 마지막 `-`는 터미널의 표준 입력에서 읽으라는 뜻이다. |
| `<<EOF`와 `EOF` | 셸이 두 표시 사이의 여러 줄을 명령에 전달한다. 마지막 `EOF`는 들여쓰기 없이 한 줄에 단독으로 쓴다. |
| `kubectl get sc low-latency -o yaml` | `sc`는 `storageclass`의 줄임말이다. `-o yaml`로 해당 리소스의 필드와 어노테이션을 펼쳐 본다. |

## Part 4. 문제 해결 전략

### 생성 시 넣을 값과 나중에 추가할 값을 나눈다

> #### 작업 전 머릿속에 그릴 순서
>
> | 순서 | 떠올릴 내용 |
> | --- | --- |
> | ① 생성 | `apply`로 이름, 프로비저너, 바인딩 모드를 지정한다. |
> | ② 기본값 지정 | `patch`로 같은 이름의 StorageClass에 어노테이션을 추가한다. |
> | **③ 판정** | **`get -o yaml`에서 처음 넣은 세 값과 나중에 넣은 한 값을 대조한다.** |

문제를 읽을 때 `existing` 뒤에 나오는 명사를 보자. 이미 준비된 것은 **프로비저너**다. 설치할 필요가 없다. 마지막 문장의 Deployment와 PVC는 수정 금지 대상이다. 확인용 PVC를 새로 만들 필요도 없다.

시험 중 기본 클래스의 긴 어노테이션 키가 기억나지 않으면 먼저 생성까지 마친다. 그다음 공식 문서에서 `patch` 예시를 찾아 대상 이름을 바꾸면 된다.

## Part 5. 공식 문서 탐색

시험용 브라우저에서 지문의 Quick Reference와 [Kubernetes 문서](https://kubernetes.io/docs/) 자체 검색을 이용한다. 검색 결과에서 외부 사이트로 이동하지 않는다. [Linux Foundation 허용 자료](https://docs.linuxfoundation.org/tc-docs/certification/certification-resources-allowed)

| 막힌 부분 | 검색어와 찾아볼 위치 |
| --- | --- |
| 생성 YAML의 들여쓰기 | [Storage Classes](https://kubernetes.io/docs/concepts/storage/storage-classes/)에서 `kind: StorageClass`를 찾는다. |
| 기본값 지정 명령 | `default storageclass`로 검색해 [Change the default StorageClass](https://kubernetes.io/docs/tasks/administer-cluster/change-default-storage-class/)에서 `kubectl patch storageclass gold`를 찾는다. |
| 터미널에서 직접 적용 | [kubectl apply](https://kubernetes.io/docs/reference/kubectl/generated/kubectl_apply/)에서 `-f -`를 찾는다. |

**문서 적용 연습** · 공식 문서의 생성 예시에도 `name: low-latency`가 보인다. 그대로 복사하면 될까? 기본값 변경 문서에는 `standard`와 `gold`가 나오는데 어느 쪽을 참고할까?

> **정답 및 해설** · 생성 예시에서 이름과 `WaitForFirstConsumer`를 유지하고 프로비저너를 `rancher.io/local-path`로 바꾼다. 초기 `annotations`와 추가 설정은 뺀다. 기본값 변경 문서에서는 `"true"`를 넣는 `gold` 예시를 골라 이름을 `low-latency`로 바꾼다. `standard` 예시는 기본 지정을 해제하는 명령이다.

2026년 12월 28일 확인 기준으로 [CKA 시험 환경](https://docs.linuxfoundation.org/tc-docs/certification/faq-cka-ckad-cks)은 v1.37, [Kubernetes 최신 릴리스](https://kubernetes.io/releases/)는 v1.38.0이다. 이 문제는 [CKA 커리큘럼](https://github.com/cncf/curriculum/blob/main/cka/README.md)의 Storage 영역 중 StorageClass와 동적 프로비저닝에 해당한다.

## Part 6. 실전 풀이

지정된 호스트에 접속한 뒤 아래 세 단계를 진행한다. 출력은 핵심 부분만 보여 주는 예시다.

```bash
ssh cka0001
```

### 1단계. low-latency 생성

```bash
kubectl apply -f - <<EOF
apiVersion: storage.k8s.io/v1
kind: StorageClass
metadata:
  name: low-latency
provisioner: rancher.io/local-path
volumeBindingMode: WaitForFirstConsumer
EOF
```

```text
storageclass.storage.k8s.io/low-latency created
```

`created`는 StorageClass가 만들어졌다는 뜻이다. 아직 이 클래스에 기본 표시를 붙이는 작업이 남아 있다.

### 2단계. 생성한 StorageClass를 기본값으로 지정

```bash
kubectl patch storageclass low-latency -p '{"metadata": {"annotations":{"storageclass.kubernetes.io/is-default-class":"true"}}}'
```

```text
storageclass.storage.k8s.io/low-latency patched
```

`patched`가 보이면 지정한 리소스에 변경 사항이 적용된 것이다. 명령의 대상은 1단계에서 `metadata.name`에 적은 `low-latency`다.

### 3단계. 최종 설정 확인

```bash
kubectl get sc low-latency -o yaml
```

출력에서 다음 네 값을 찾는다. 실제 화면에는 생성 시각 등 다른 필드도 함께 나온다.

```yaml
apiVersion: storage.k8s.io/v1
kind: StorageClass
metadata:
  annotations:
    storageclass.kubernetes.io/is-default-class: "true"
  name: low-latency
provisioner: rancher.io/local-path
volumeBindingMode: WaitForFirstConsumer
```

> #### 최종 출력에서 읽을 두 곳
>
> - **metadata 안** · `name`이 `low-latency`이고, `annotations`의 `storageclass.kubernetes.io/is-default-class` 값이 `"true"`인지 본다.
> - **metadata 밖** · `provisioner`가 `rancher.io/local-path`이고, `volumeBindingMode`가 `WaitForFirstConsumer`인지 본다.

**알아두면 좋은 내용** · 이 조회로는 `low-latency`의 기본 지정 여부를 확인한다. 클러스터에 기본 클래스가 여럿이면 클래스를 생략한 새 PVC에는 가장 최근에 생성된 기본 클래스가 선택된다. 이 문제에서는 다른 StorageClass의 설정을 변경하라는 지시가 없으므로 여기서 마친다. [Kubernetes의 기본 클래스 선택 기준](https://kubernetes.io/docs/concepts/storage/storage-classes/#default-storageclass)

## Part 7. 능동적 복습

답을 읽기 전에 각 질문에 한 문장으로 답해 보자.

**1. `low-latency`와 `rancher.io/local-path` 중 `patch` 뒤에 적을 리소스 이름은 무엇인가?**

> **정답 및 해설** · `low-latency`다. `patch`로 바꿀 대상은 StorageClass다. 프로비저너 이름은 생성 YAML의 `provisioner`에 쓴다.

**2. 새 PVC가 기본 클래스를 선택했는데도 볼륨이 바로 연결되지 않을 수 있는 이유는 무엇인가?**

> **정답 및 해설** · `WaitForFirstConsumer`는 PVC를 사용할 파드의 배치 조건을 고려할 때까지 볼륨 준비와 연결을 미룬다. 클래스 선택은 이미 끝났을 수 있다.

**3. 생성 명령이 성공했다. 지문의 `Make the newly created StorageClass ... the default`를 끝내려면 어떤 작업이 남았는가?**

> **정답 및 해설** · 방금 만든 StorageClass에 `kubectl patch`로 기본 어노테이션을 추가한다. `metadata.annotations`에 문자열 `"true"`를 넣어야 한다.

## Part 8. 실전 훈련

처음에는 지문에서 필요한 값만 골라낸다. 마지막에는 영어 지문만 보고 접속부터 기본값 지정까지 직접 작성해 본다.

### 훈련 1. 두 이름의 자리를 구분하기

> Create a new StorageClass named fast-disk that uses the existing provisioner rancher.io/local-path.

`metadata.name`과 `provisioner`에 각각 어떤 값을 넣을까? 나중에 기본 클래스 지정 명령을 쓸 때 다시 사용할 값은 어느 쪽일까?

#### 정답 및 해설

```yaml
metadata:
  name: fast-disk
provisioner: rancher.io/local-path
```

`named` 뒤에서 리소스 이름을 찾는다. 기본값을 지정할 때도 같은 이름을 사용하므로 명령은 `kubectl patch storageclass fast-disk`로 시작한다.

### 훈련 2. 생성 YAML을 기억해서 쓰기

`low-latency`를 만들고 기존 `rancher.io/local-path`를 사용한다. PVC를 사용하는 파드의 배치 조건을 고려해 볼륨을 준비해야 한다. 기본 지정은 나중에 한다. 아래 빈칸 세 곳을 채워 보자.

```yaml
apiVersion: storage.k8s.io/v1
kind: StorageClass
metadata:
  name: ___
___: rancher.io/local-path
volumeBindingMode: ___
```

#### 정답 및 해설

```yaml
apiVersion: storage.k8s.io/v1
kind: StorageClass
metadata:
  name: low-latency
provisioner: rancher.io/local-path
volumeBindingMode: WaitForFirstConsumer
```

두 번째 빈칸은 담당자를 지정하는 `provisioner`다. 마지막 조건을 읽으면 `WaitForFirstConsumer`를 떠올린다. 이 줄을 빼면 기본 동작인 `Immediate`가 적용된다.

### 훈련 3. PVC 작성 습관으로 생긴 오류 찾기

동료가 생성 YAML의 일부분을 아래처럼 작성했다. 세 값의 철자는 정확하다. 구조상 잘못된 부분을 고쳐 보자.

```yaml
metadata:
  name: low-latency
spec:
  provisioner: rancher.io/local-path
  volumeBindingMode: WaitForFirstConsumer
```

#### 정답 및 해설

```yaml
metadata:
  name: low-latency
provisioner: rancher.io/local-path
volumeBindingMode: WaitForFirstConsumer
```

`spec:` 줄을 지우고 그 아래 두 줄의 들여쓰기도 없앤다. StorageClass의 두 필드는 모두 `metadata`와 같은 깊이에 있어야 한다.

### 훈련 4. 기본값 지정 명령을 직접 완성하기

`low-latency`는 이미 생성했다. 공식 문서에서 `standard`의 기본 지정을 해제하는 예시를 찾았다. 예시의 두 값을 어떻게 바꿔야 할까? 빈칸을 채워 기본 지정 명령을 완성해 보자.

```text
kubectl patch storageclass ___ -p '{"metadata": {"annotations":{"storageclass.kubernetes.io/is-default-class":"___"}}}'
```

#### 정답 및 해설

```bash
kubectl patch storageclass low-latency -p '{"metadata": {"annotations":{"storageclass.kubernetes.io/is-default-class":"true"}}}'
```

`standard`를 `low-latency`로, `"false"`를 `"true"`로 바꾼다. 대상 이름만 바꾸면 기본 지정을 해제하는 명령이 된다.

### 훈련 5. 지문만 보고 풀기

> You must connection to the correct host.  
> Failure to do so may result in a zero score.

```text
[candidate@base] $ ssh cka0001
```

**TASK**

> - Create a new **StorageClass named low-latency** that uses the existing **provisioner rancher.io/local-path**.
> - Set the **VolumeBindingMode** to **WaitForFirstConsumer**. (Mandatory or the score will be reduced.)
> - Make the newly created StorageClass (low-latency) the **default StorageClass** in the cluster.
> - **Do NOT modify** any existing Deployments or PersistentVolumeClaims. (If modified, the score will be reduced)

#### 정답 및 해설

```bash
ssh cka0001
```

접속한 호스트에서 실행한다.

```bash
kubectl apply -f - <<EOF
apiVersion: storage.k8s.io/v1
kind: StorageClass
metadata:
  name: low-latency
provisioner: rancher.io/local-path
volumeBindingMode: WaitForFirstConsumer
EOF

kubectl patch storageclass low-latency -p '{"metadata": {"annotations":{"storageclass.kubernetes.io/is-default-class":"true"}}}'

kubectl get sc low-latency -o yaml
```

`Create`와 `Set`을 읽고 생성 YAML에 세 값을 적는다. `newly created`에서 방금 만든 이름을 다시 꺼내 `patch` 대상으로 쓴다. 마지막 조회에서 세 값이 그대로 있고 기본 어노테이션이 `"true"`이면 풀이를 마친다.

## Part 9. 최종 복습

> #### 지문에서 명령까지
>
> - **Create + Set** · `apply`로 `low-latency`, `rancher.io/local-path`, `WaitForFirstConsumer`를 지정한다.
> - **Make default** · `patch`로 `metadata.annotations`에 기본 표시를 붙인다.
> - **Do NOT modify** · 기존 Deployment와 PVC는 그대로 둔다.

- [ ] 지문에 지정된 호스트에서 작업했다.
- [ ] 생성할 때 `name`만 `metadata` 안에 넣고 나머지 두 필드는 최상위에 적었다.
- [ ] 생성 후 `low-latency`에 기본 어노테이션을 추가했다.
- [ ] YAML에서 이름, 프로비저너, 바인딩 모드와 기본 표시를 확인했다.
- [ ] 기존 Deployment와 PVC를 수정하지 않았다.

**한 문장 복습** · 세 값으로 StorageClass를 만들고, 같은 이름에 `patch`로 기본 표시를 붙인 뒤, YAML에서 네 값을 확인한다.
