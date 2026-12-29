---
title: "[CKA] PVC"
description: "PVC 문제 해설"
pubDate: "2026-12-28"
slug: "cka-pvc"
topic: "cloud-native/kubernetes"
category: "Kubernetes"
tags: []
draft: false
---

# CKA 실전 3-2 | 기존 PV를 재사용해 MariaDB Deployment 복구하기

삭제된 MariaDB를 다시 배포했더니 파드가 `Running`이 됐다. 그런데 이전에 저장한 데이터가 하나도 보이지 않는다. 무엇을 먼저 확인해야 할까?

이 문제에서 끝까지 기억해야 할 값은 **처음 조회한 PV의 이름**이다. 새 PVC가 어떤 저장소에 연결됐는지 확인해야 빈 데이터베이스를 띄우는 실수를 피할 수 있다.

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

> A user accidentally deleted the MariaDB Deployment in the mariadb namespace, which was configured with persistent storage. Your responsibility is re-establish the Deployment while ensuring data is preserved by reusing the available PersistentVolume.
>
> - A PersistentVolume already exists and is retained for reuse (only one PV exists).
> - Create a **PersistentVolumeClaim (PVC) named mariadb** in the **mariadb namespace** with the following spec:
>   - Access mode: **ReadWriteOnce**
>   - Storage: **250Mi**
> - **Edit the MariaDB Deploy file located at ~/mariadb-deploy.yaml** to use the PVC created in the previous step.
> - Apply the updated Deployment file to the cluster.
> - Ensure the MariaDB Deployment is running and Stable

### 무엇이 삭제됐고 무엇이 남아 있을까?

`deleted`를 보면 바로 Deployment를 다시 만들고 싶어진다. 먼저 문장 끝의 `reusing`을 읽자. 기존 데이터를 담은 저장소는 남아 있으므로, 새로 띄울 MariaDB가 그 저장소를 사용하도록 연결해야 한다.

```mermaid
flowchart LR
    A["복구 전
파드 삭제"]:::stop --> B[("기존 PV
데이터 보존")]:::ok
    B --> C["복구 후
PVC로 연결"]:::op
    classDef op fill:#e0edff,stroke:#3674ce,color:#103e82,stroke-width:1.5px
    classDef ok fill:#dcf8ee,stroke:#149174,color:#075b49,stroke-width:1.5px
    classDef stop fill:#ffe7e9,stroke:#d55367,color:#902137,stroke-width:1.5px
```

복구 전후에 바뀌는 것은 파드와 저장소의 연결이다. 기존 데이터는 같은 PV에 남아 있다.

> #### 지문의 세 동사가 알려 주는 작업
>
> - **Reuse · 다시 사용한다** 이미 있는 PV 한 개를 찾는다. 기존 데이터를 보존하기 위해 이 PV를 그대로 둔다.
> - **Create · 새로 만든다** `mariadb` 네임스페이스에 `mariadb`라는 PVC를 만든다.
> - **Edit & Apply · 고쳐서 적용한다** 제공된 `~/mariadb-deploy.yaml`에서 새 PVC를 참조하도록 수정하고 배포한다.

**완료 기준**은 PVC가 기존 PV에 연결되고, 그 PVC를 사용하는 MariaDB 파드가 준비 상태를 유지하는 것이다.

## Part 2. 핵심 개념

### PV와 PVC는 어떻게 다를까?

**PV(PersistentVolume)** 는 클러스터에서 사용할 수 있는 실제 저장 공간을 나타내는 리소스다. 파드와 수명이 분리되어 있어 이 문제처럼 파드가 사라진 뒤에도 기존 저장소를 다시 사용할 수 있다.

**PVC(PersistentVolumeClaim)** 는 애플리케이션이 사용할 저장 공간을 요청하는 리소스다. 필요한 용량과 접근 방식 등을 적는다. 쿠버네티스가 PVC를 조건에 맞는 PV와 연결하는 것을 **바인딩(Binding)** 이라고 한다.

**Deployment**는 애플리케이션을 실행할 파드를 만들고 관리한다. 이 문제에서는 Deployment 파일에 파드가 사용할 PVC 이름을 적는다.

```mermaid
flowchart LR
    subgraph NS["mariadb 네임스페이스"]
        P["파드"]:::op --> C["PVC
mariadb"]:::cfg
    end
    C <-->|바인딩| V[("PV")]:::ok
    classDef op fill:#e0edff,stroke:#3674ce,color:#103e82,stroke-width:1.5px
    classDef cfg fill:#eee9ff,stroke:#8761d6,color:#4a2686,stroke-width:1.5px
    classDef ok fill:#dcf8ee,stroke:#149174,color:#075b49,stroke-width:1.5px
```

`mariadb` 네임스페이스의 파드는 `claimName: mariadb`로 같은 네임스페이스의 PVC를 참조한다. PVC에 바인딩된 PV는 클러스터 범위의 리소스다.

**마운트**는 저장 공간의 내용을 컨테이너 안의 특정 경로에서 사용할 수 있게 하는 작업이다. 강의 예시에서 MariaDB는 `/var/lib/mysql` 경로를 통해 기존 데이터에 접근한다.

### PVC에 어떤 조건을 적을까?

| 조건 | 이번 문제에서의 의미 |
|---|---|
| `accessModes` | `ReadWriteOnce`로 요청한다. 조회 결과에서는 `RWO`로 줄여 표시한다. |
| `resources.requests.storage` | 최소 `250Mi`의 저장 공간을 요청한다. |
| `storageClassName` | 사용할 저장소 분류인 StorageClass의 이름이다. 기존 PV에서 읽어 온다. |
| `volumeMode` | 저장 공간을 어떤 형태로 사용할지 정한다. 생략하면 `Filesystem`이다. |

`ReadWriteOnce`는 한 노드에서 읽기와 쓰기가 가능하다는 뜻이다. 노드는 파드를 실행하는 컴퓨터다. 같은 노드의 여러 파드가 사용할 수도 있다.

> #### 250Mi를 요청하면 500Mi PV에도 연결될까?
>
> | 구분 | 용량 비교 · 한 칸은 50Mi |
> | --- | --- |
> | PVC 요청 | `█████░░░░░` 250Mi |
> | 기존 PV | `██████████` 500Mi |
> | 판단 | 다른 조건도 맞으면 **연결 가능** |

PVC의 용량은 필요한 최소 크기다. PV가 더 커도 연결할 수 있다. 예를 들어 500Mi PV가 연결되면 `k get pvc`의 `CAPACITY`에 500Mi가 표시될 수 있다. 문제에서 요구한 요청량은 그대로 `250Mi`를 쓴다. [공식 문서의 Binding](https://kubernetes.io/docs/concepts/storage/persistent-volumes/)

### 알아두면 좋은 내용 · volumeMode를 생략하는 이유

> #### 저장 공간을 사용하는 두 방식
>
> - **Filesystem** 파일과 디렉터리로 사용한다. 이번 예시처럼 `/var/lib/mysql` 경로에 연결할 때 쓴다.
> - **Block** 저장 장치를 직접 사용한다. 이번 문제에서는 따로 설정할 필요가 없다.

PV와 PVC의 볼륨 모드는 서로 맞아야 한다. 기존 PV가 `Filesystem`이면 강의 영상처럼 PVC에 `volumeMode: Filesystem`을 명시해도 되고, 기본값이므로 생략해도 된다. [Kubernetes v1.37 Volume Mode](https://v1-37.docs.kubernetes.io/docs/concepts/storage/persistent-volumes/)

## Part 3. 명령어와 YAML 읽기

### PV 조회에만 네임스페이스가 없는 이유

```bash
k get pv
k get pvc -n mariadb
k get pod -n mariadb
```

이 글에서는 강의와 같이 `kubectl`의 별칭인 `k`를 사용한다. 별칭이 없는 환경에서는 `k`를 `kubectl`로 바꿔 쓰면 된다. [CKA 시험 환경 안내](https://docs.linuxfoundation.org/tc-docs/certification/tips-cka-and-ckad)

| 구성 요소 | 뜻 |
|---|---|
| `get` | 현재 리소스 상태를 조회한다. |
| `pv` | 클러스터 전체에 속하는 저장소 리소스다. 네임스페이스를 지정하지 않는다. |
| `pvc`, `pod` | 네임스페이스에 속한다. 파드와 사용할 PVC는 같은 네임스페이스에 있어야 한다. |
| `-n mariadb` | `mariadb` 네임스페이스를 지정한다. 생략하면 현재 접속 설정의 기본 범위를 사용한다. |

### 두 가지 apply 명령 읽기

`k apply -f - <<EOF`는 터미널에 YAML을 직접 입력할 때 쓰는 첫 줄이다. 전체 명령은 6부의 2단계에 있다.

- `apply`는 작성한 설정을 클러스터에 반영한다. 리소스가 없으면 생성하고 이미 있으면 변경 사항을 적용한다.
- `-f`는 설정을 어디에서 읽을지 지정한다. 그 뒤의 `-`는 터미널의 표준 입력을 뜻한다.
- `<<EOF`는 셸에서 다음 줄부터 종료 표시인 `EOF`까지의 내용을 명령에 전달한다. 마지막 `EOF`는 들여쓰기 없이 한 줄에 단독으로 쓴다.

```bash
k apply -f ~/mariadb-deploy.yaml -n mariadb
```

이번에는 `-f` 뒤에 파일 경로가 있다. 이미 제공된 Deployment 파일을 읽어 적용한다. `~`는 현재 사용자의 홈 디렉터리다. [kubectl apply 예시](https://kubernetes.io/docs/reference/kubectl/generated/kubectl_apply/)

### 같은 이름끼리 짝을 찾는 법

> #### 어느 칸에 어떤 이름을 넣을까?
>
> | 필드 | 값의 출처 |
> | --- | --- |
> | `storageClassName` | 기존 PV의 `STORAGECLASS` 열 |
> | 볼륨 `name` | 파드 안에서 볼륨을 연결할 이름. 강의 예시는 `mysql-persistent-storage` |
> | `claimName` | 새 PVC의 `metadata.name`인 **mariadb** |

`claimName`에는 파드가 사용할 PVC 이름을 적는다. 이 자리에 PV 이름이나 StorageClass 이름을 넣지 않는다.

## Part 4. 문제 해결 전략

### 문제에 없는 값부터 찾는다

지문에는 PVC 이름, 네임스페이스, 접근 모드, 요청 용량이 모두 있다. 빠진 값은 기존 PV의 이름과 StorageClass다. 그래서 첫 조회가 `k get pv`다.

```mermaid
flowchart TD
    A["PV 이름과 클래스 기록"]:::base --> B["PVC 생성 · 250Mi / RWO"]:::op
    B --> C{"Bound 상태인가?"}:::check
    C -->|아니요| D["바인딩 조건 확인"]:::stop
    C -->|예| E{"기존 PV와
일치하는가?"}:::check
    E -->|아니요| F["연결 대상 재확인"]:::stop
    E -->|예| G["PVC 연결 후 배포"]:::ok
    classDef op fill:#e0edff,stroke:#3674ce,color:#103e82,stroke-width:1.5px
    classDef ok fill:#dcf8ee,stroke:#149174,color:#075b49,stroke-width:1.5px
    classDef stop fill:#ffe7e9,stroke:#d55367,color:#902137,stroke-width:1.5px
    classDef check fill:#fff1cc,stroke:#cc8118,color:#82410c,stroke-width:1.5px
    classDef base fill:#edf2f8,stroke:#718399,color:#24374e,stroke-width:1.5px
```

`Bound`가 보이면 PVC의 `VOLUME`을 처음 기록한 PV 이름과 대조한다. 일치하면 Deployment 파일에 `claimName: mariadb`를 지정하고, 배포한 뒤 파드 상태를 확인한다.

> #### 두 번 비교하면 연결 실수를 찾을 수 있다
>
> - **첫 번째 비교** PV의 `NAME`과 PVC의 `VOLUME`을 비교한다. 원래 저장소를 다시 사용했는지 확인하는 단계다.
> - **두 번째 비교** PVC의 `NAME`과 Deployment 파일의 `claimName`을 비교한다. MariaDB가 그 PVC를 사용하도록 설정했는지 확인하는 단계다.

## Part 5. 공식 문서 탐색

시험용 브라우저에서 문제의 Quick Reference나 [Kubernetes 문서](https://kubernetes.io/docs/)의 자체 검색을 사용한다. 외부 검색 결과는 열지 않는다. [Linux Foundation 허용 자료](https://docs.linuxfoundation.org/tc-docs/certification/certification-resources-allowed)

| 막힌 부분 | 문서에서 찾을 영어 |
|---|---|
| PVC YAML 작성 | [Persistent Volumes](https://kubernetes.io/docs/concepts/storage/persistent-volumes/)에서 `kind: PersistentVolumeClaim`을 찾는다. |
| 파드에서 PVC 사용 | 같은 문서의 `Claims As Volumes`에서 `claimName`의 위치를 본다. |
| StorageClass와 바인딩 시점 | [Storage Classes](https://kubernetes.io/docs/concepts/storage/storage-classes/)에서 `Volume binding mode`를 찾는다. |
| 터미널에서 YAML 입력 | [kubectl Quick Reference](https://kubernetes.io/docs/reference/kubectl/quick-reference/)에서 `apply -f -`를 찾는다. |

**문서 적용 연습** · 공식 예시에 `claimName: myclaim`이 있다. 지금 문제에 적용하려면 무엇으로 바꿀까?

> **정답 및 해설** · `claimName: mariadb`로 바꾼다. 공식 예시의 `myclaim`은 그 예시에서 만든 PVC의 이름이다. 이번 문제에서는 PVC의 `metadata.name`이 `mariadb`다.

2026년 12월 28일 확인 기준으로 [CKA 시험 환경](https://docs.linuxfoundation.org/tc-docs/certification/faq-cka-ckad-cks)은 v1.37, [Kubernetes 최신 릴리스](https://kubernetes.io/releases/)는 v1.38.0이다. 이 문제는 [CKA 커리큘럼](https://github.com/cncf/curriculum/blob/main/cka/README.md)의 Storage 영역 중 PV와 PVC 관리에 해당한다.

## Part 6. 실전 풀이

문제에 지정된 호스트로 먼저 접속한다. `candidate@cka0001`이 보이면 여섯 단계를 진행한다.

```bash
ssh cka0001
```

### 1단계. 기존 PV에서 StorageClass 이름 확인

```bash
k get pv
```

아래는 필요한 열만 추린 **예시**다. `db-pv`와 `500Mi`는 설명을 위해 넣은 값이다. `local-path`도 강의 풀이의 예시이므로 실제 조회 결과를 우선한다.

```text
NAME    CAPACITY   ACCESS MODES   STATUS      STORAGECLASS
db-pv   500Mi      RWO            Available   local-path
```

- `NAME`은 `db-pv`다. 3단계에서 다시 비교할 값이다.
- `STORAGECLASS`는 `local-path`다. 2단계의 PVC에 넣는다.
- `RWO`를 지원하고 용량이 `250Mi` 이상이다. `Available`이므로 새 PVC에 연결할 수 있다.

> **주의** · 데이터가 보존됐다는 말만으로 PV가 `Available`이라고 단정하지 않는다. `Released`는 이전 PVC가 사라졌지만 재사용 준비가 끝나지 않은 상태다. `Bound`라면 이미 연결된 PVC가 있다. 이런 경우 기존 PV나 데이터를 삭제하지 말고 먼저 연결 상태를 확인한다. [PV 상태와 Retain 정책](https://kubernetes.io/docs/concepts/storage/persistent-volumes/)

### 2단계. mariadb PVC 생성

조회한 StorageClass가 `local-path`인 경우다. 다른 값이 보였다면 `storageClassName`을 그 값으로 바꾼다. 기존 PV에 클래스가 없다면 `storageClassName: ""`로 명시해 기본 클래스가 자동 지정되지 않도록 한다.

```bash
k apply -f - <<EOF
apiVersion: v1
kind: PersistentVolumeClaim
metadata:
  name: mariadb
  namespace: mariadb
spec:
  accessModes:
    - ReadWriteOnce
  resources:
    requests:
      storage: 250Mi
  storageClassName: local-path
EOF
```

`persistentvolumeclaim/mariadb created`와 비슷한 메시지가 나오면 PVC가 생성된 것이다. 실제로 어느 PV에 연결됐는지는 다음 단계에서 확인한다.

**YAML을 읽는 순서**

1. `apiVersion: v1`과 `kind: PersistentVolumeClaim`으로 만들 리소스를 선언한다.
2. `metadata.name`과 `metadata.namespace`는 각각 PVC 이름과 작업 범위다. 우연히 둘 다 `mariadb`다.
3. `spec.accessModes`는 목록이므로 `ReadWriteOnce` 앞에 `-`를 붙인다.
4. `storage`는 `resources → requests` 아래에 놓는다. `storageClassName`은 `resources`와 같은 깊이에 둔다.

**알아두면 좋은 내용** · 강의 풀이처럼 조건에 맞는 기존 PV가 하나라면 위의 방식으로 연결을 확인한다. 특정 PV만 사용하도록 명시하려면 PVC를 **만들기 전에** `spec.volumeName`에 1단계에서 확인한 PV 이름을 넣을 수 있다. 예시에서는 `volumeName: db-pv`를 `storageClassName`과 같은 깊이에 둔다. [기존 PV 지정 방법](https://kubernetes.io/docs/concepts/storage/persistent-volumes/)

### 3단계. PV와 PVC 연결 확인

```bash
k get pvc -n mariadb
```

**출력 예시**

```text
NAME      STATUS   VOLUME   CAPACITY   ACCESS MODES   STORAGECLASS
mariadb   Bound    db-pv    500Mi      RWO            local-path
```

> #### Bound가 떴을 때 꼭 볼 두 칸
>
> | 확인할 열 | 해석 |
> | --- | --- |
> | `STATUS` | `Bound`이면 PVC와 PV가 연결됐다. |
> | `VOLUME` | 처음 조회한 PV 이름과 같은 **db-pv**인지 확인한다. |

`VOLUME`이 처음 본 이름과 다르면 다른 저장소에 연결된 것이다. 이 상태로 MariaDB를 배포하지 말고 PVC의 클래스와 기존 PV의 상태를 다시 확인한다.

**`Pending`이면** `k describe pvc mariadb -n mariadb`를 실행해 아래쪽 `Events`를 본다. 파드가 만들어지기를 기다린다는 메시지가 있다면 `WaitForFirstConsumer` 방식일 수 있다. 이 경우 4~5단계로 진행한 뒤 다시 PVC를 조회해 기존 PV에 연결됐는지 확인한다. [StorageClass의 바인딩 시점](https://kubernetes.io/docs/concepts/storage/storage-classes/)

### 4단계. Deployment 파일에서 claimName 수정

```bash
vi ~/mariadb-deploy.yaml
```

vi에서 `/claimName`을 입력하고 Enter를 누른다. 기존 항목이 있으면 값만 `mariadb`로 바꾼다. 아래는 제출할 파일에서 확인할 **구조 예시**다. 실제 파일의 이미지와 환경 변수 등 나머지 설정은 그대로 유지한다.

```yaml
spec:
  template:
    spec:
      containers:
        - name: mariadb
          volumeMounts:
            - name: mysql-persistent-storage
              mountPath: /var/lib/mysql
      volumes:
        - name: mysql-persistent-storage
          persistentVolumeClaim:
            claimName: mariadb
```

**같아야 하는 이름은 두 쌍이다.** 위쪽 두 칸은 볼륨 이름을, 아래쪽 두 칸은 PVC 이름을 비교한다.

```mermaid
flowchart TD
    M["volumeMounts의 name
mysql-persistent-storage"]:::op -->|같은 볼륨 이름| V["volumes의 name
mysql-persistent-storage"]:::op
    V -->|이 볼륨이 참조할 PVC| C["claimName
mariadb"]:::cfg
    C -->|같은 PVC 이름| P["PVC의 metadata.name
mariadb"]:::cfg
    classDef op fill:#e0edff,stroke:#3674ce,color:#103e82,stroke-width:1.5px
    classDef cfg fill:#eee9ff,stroke:#8761d6,color:#4a2686,stroke-width:1.5px
```

`containers`와 `volumes`는 모두 `spec.template.spec` 바로 아래에 있다. `claimName`은 `persistentVolumeClaim`보다 한 단계 더 들여쓴다.

`claimName`이 없다면 기존 `volumes`에서 컨테이너가 사용하는 볼륨을 찾고, 그 항목의 소스를 `persistentVolumeClaim`으로 연결한다. 같은 이름의 볼륨을 또 만들지 않는다. 저장할 때는 Esc를 누른 뒤 `:wq`와 Enter를 입력한다.

### 5단계. 수정한 Deployment 파일 적용

```bash
k apply -f ~/mariadb-deploy.yaml -n mariadb
```

`deployment.apps/… created` 또는 `configured` 메시지와 실제 Deployment 이름을 확인한다.

> **경로 확인** · 강의 풀이의 적용 예시는 `pvc-restore/mariadb-deploy.yaml`이다. 이 경로는 현재 작업 디렉터리에 따라 달라진다. 여기서는 문제에서 지정하고 4단계에서 편집한 `~/mariadb-deploy.yaml`을 그대로 적용한다.

### 6단계. MariaDB 파드 생성과 안정 상태 확인

```bash
k get pod -n mariadb
```

아래는 컨테이너 한 개가 있는 파드의 예시다. 실제 파드 이름과 개수는 Deployment 파일에 따라 달라진다.

```text
NAME                       READY   STATUS    RESTARTS   AGE
mariadb-7c8d9b6f5d-abcde   1/1     Running   0          45s
```

`Running`이면서 `READY`의 두 숫자가 같은지 본다. 잠시 후 같은 명령을 한 번 더 실행해 준비 상태가 유지되고 `RESTARTS`가 계속 늘지 않는지 확인한다. 생성 직후의 `ContainerCreating`만 보고 실패로 판단하지 않는다.

> #### 복구가 끝났다고 판단하는 근거
>
> - **저장소** PVC가 `Bound`이고 `VOLUME`이 처음 확인한 PV 이름과 같다.
> - **연결** Deployment 파일의 `claimName`이 `mariadb`이고 지정한 파일을 적용했다.
> - **실행** MariaDB 파드가 모두 준비됐고 반복 재시작이 없다.

Deployment의 목표 개수와 준비된 개수를 함께 보려면 `k get deployment -n mariadb`로 `READY`와 `AVAILABLE`을 확인한다. 이 확인으로 기존 볼륨의 재연결과 실행 상태를 판단할 수 있다. 데이터베이스 내부의 개별 레코드까지 검증하려면 별도 조회가 필요하며, 원문에는 조회할 데이터가 지정돼 있지 않다.

## Part 7. 능동적 복습

한 문장으로 먼저 답한 뒤 바로 아래 해설과 비교해 보자.

**복습 1.** MariaDB Deployment가 삭제됐는데 왜 PV를 새로 만들지 않을까?

> **정답 및 해설** · 기존 데이터는 남아 있는 저장소에 있다. 그 PV에 새 PVC를 연결해야 MariaDB가 같은 저장소를 다시 사용할 수 있다.

**복습 2.** `k get pv`와 `k get pvc -n mariadb`에서 네임스페이스 옵션이 다른 이유는 무엇일까?

> **정답 및 해설** · PV는 클러스터 전체에 속하고 PVC는 네임스페이스에 속한다. MariaDB 파드와 PVC는 같은 `mariadb` 네임스페이스에 있어야 한다.

**복습 3.** 강의 영상의 `volumeMode: Filesystem`을 풀이 YAML에서 생략해도 되는 이유는 무엇일까?

> **정답 및 해설** · `volumeMode`의 기본값이 `Filesystem`이기 때문이다. 기존 PV도 이 모드를 사용할 때 생략할 수 있다.

## Part 8. 실전 훈련

처음에는 1번부터 순서대로 연습한다. 복습할 때는 5번을 먼저 풀고, 손이 멈춘 단계만 다시 연습한다.

### 훈련 1. 지문에서 첫 명령 떠올리기

> A PersistentVolume already exists and is retained for reuse (only one PV exists).

어떤 명령을 먼저 실행할까? PVC를 만들 때 쓸 열과 나중에 기존 저장소를 확인할 때 쓸 열을 각각 적어 보자.

#### 정답 및 해설

```bash
k get pv
```

`STORAGECLASS`는 PVC의 `storageClassName`에 넣는다. `NAME`은 PVC가 연결된 후 `VOLUME`과 비교한다. PV를 새로 만들면 기존 데이터를 다시 사용하라는 조건을 놓치게 된다.

---

### 훈련 2. PVC 조건을 YAML로 옮기기

조회한 PV의 StorageClass가 `local-path`다. 지문에서 요구한 PVC를 만들기 위해 다음 빈칸을 채워 보자.

```yaml
metadata:
  name: ____
  namespace: ____
spec:
  accessModes:
    - ____
  resources:
    requests:
      storage: ____
  storageClassName: ____
```

#### 정답 및 해설

```yaml
metadata:
  name: mariadb
  namespace: mariadb
spec:
  accessModes:
    - ReadWriteOnce
  resources:
    requests:
      storage: 250Mi
  storageClassName: local-path
```

`k apply -f - <<EOF`로 입력할 때는 이 앞에 `apiVersion: v1`과 `kind: PersistentVolumeClaim`을 넣고 끝에 `EOF`를 쓴다. 조회 표의 `RWO`는 약자이므로 YAML에는 `ReadWriteOnce`라고 쓴다.

---

### 훈련 3. 연결 결과 판별하기

처음 본 PV 이름은 `db-pv`였다. 다음 결과가 나왔다면 바로 Deployment를 배포해도 될까?

```text
NAME      STATUS   VOLUME
mariadb   Bound    pvc-new-001
```

#### 정답 및 해설

**배포를 보류한다.** `Bound`는 연결 성공을 뜻하지만 `pvc-new-001`은 처음 확인한 `db-pv`와 다르다.

```bash
k get pv
k get pvc -n mariadb
```

두 이름과 StorageClass를 대조한다. 기존 PV는 보존하고, 다른 저장소에 연결된 이유를 확인한다.

---

### 훈련 4. claimName에 넣을 이름 고르기

PV 이름은 `db-pv`, PVC 이름은 `mariadb`, 볼륨 이름은 `mysql-persistent-storage`다. 편집할 파일을 여는 명령과 빈칸에 들어갈 값을 써 보자.

```yaml
volumes:
  - name: mysql-persistent-storage
    persistentVolumeClaim:
      claimName: ____
```

#### 정답 및 해설

```bash
vi ~/mariadb-deploy.yaml
```

```yaml
volumes:
  - name: mysql-persistent-storage
    persistentVolumeClaim:
      claimName: mariadb
```

`claimName`에는 PVC 이름을 넣는다. `mysql-persistent-storage`는 컨테이너의 `volumeMounts`와 볼륨을 연결하는 이름이다.

---

### 훈련 5. 지문만 보고 풀기

MariaDB Deployment가 삭제됐지만 기존 데이터가 있는 PV 한 개는 사용 가능하다. `cka0001`에 접속해 다음 조건으로 복구해 보자. 연습에서는 PV 조회 결과의 StorageClass가 `local-path`라고 가정한다.

- 네임스페이스와 PVC 이름은 모두 `mariadb`다.
- 접근 모드는 `ReadWriteOnce`이고 요청 용량은 `250Mi`다.
- `~/mariadb-deploy.yaml`을 수정해 배포하고 MariaDB가 안정적으로 실행되는지 확인한다.

메모장에 명령어와 수정할 YAML을 실제로 입력할 순서대로 적어 보자.

#### 정답 및 해설

**접속한 뒤 기존 PV를 조회하고 PVC를 만든다.**

```bash
ssh cka0001
k get pv
```

```bash
k apply -f - <<EOF
apiVersion: v1
kind: PersistentVolumeClaim
metadata:
  name: mariadb
  namespace: mariadb
spec:
  accessModes:
    - ReadWriteOnce
  resources:
    requests:
      storage: 250Mi
  storageClassName: local-path
EOF
```

**PVC와 PV가 연결됐는지 확인하고 파일을 연다.**

```bash
k get pvc -n mariadb
vi ~/mariadb-deploy.yaml
```

**편집기에서** `volumes`의 해당 항목 아래에 있는 참조를 다음과 같이 맞추고 저장한다.

```yaml
persistentVolumeClaim:
  claimName: mariadb
```

**터미널에서** 수정한 파일을 적용한 뒤 파드 상태를 확인한다.

```bash
k apply -f ~/mariadb-deploy.yaml -n mariadb
k get pod -n mariadb
```

놓치기 쉬운 부분은 두 가지다. PVC의 `VOLUME`이 처음 본 PV인지 비교하고, `vi`에서 수정한 파일과 `apply`에 넘긴 파일이 같은지 확인한다.

## Part 9. 최종 복습

- [ ] `k get pv`에서 기존 PV 이름과 StorageClass를 확인했다.
- [ ] `mariadb` 네임스페이스에 `mariadb` PVC를 만들었다.
- [ ] `ReadWriteOnce`와 `250Mi`를 정확히 지정했다.
- [ ] PVC가 `Bound`이고 `VOLUME`은 처음 본 PV 이름과 같다.
- [ ] 제공된 Deployment 파일의 `claimName`이 `mariadb`다.
- [ ] 수정한 파일을 적용했고 파드가 `Running`과 준비 상태를 유지한다.

**한 문장으로 기억하기** · 기존 PV는 보존하고, PVC로 그 저장소를 요청한 뒤, MariaDB가 PVC 이름으로 연결하게 한다.
