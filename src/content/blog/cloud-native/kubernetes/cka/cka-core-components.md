---
title: "[CKA] Core Components"
description: "서버 이전 후 etcd 접속 주소와 스케줄러 CPU 요청량을 점검해 단일 노드 클러스터를 복구합니다."
pubDate: "2026-12-30"
slug: "cka-core-components"
topic: "cloud-native/kubernetes/cka"
category: "CKA"
tags: []
draft: false
---

# CKA 실전 5-2 | 서버 이전 후 멈춘 단일 노드 클러스터 복구하기

서버를 옮긴 뒤 `kubectl get pod -A`를 실행했더니 파드 목록 대신 연결 오류가 나온다. 고장 난 파드를 찾으려면 파드 목록부터 봐야 할 것 같은데, 이때는 어디를 열어야 할까?

**접속한 노드에서 kubelet 로그와 `/etc/kubernetes/manifests/` 안의 파일을 확인할 수 있다.** 이번 문제에서는 두 파일에 적힌 etcd 주소를 비교하는 것부터 시작한다.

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

**Quick Reference** · [Components](https://kubernetes.io/docs/concepts/overview/components/) · [ETCD](https://kubernetes.io/docs/tasks/administer-cluster/configure-upgrade-etcd/)

> You must connection to the correct host.  
> Failure to do so may result in a zero score.

```text
[candidate@base] $ ssh cka0001
```

**TASK**

> A kubeadm provisioned cluster was migrated to a new machine. Requires configuration changes to run successfully.
>
> - We need fix a single-node cluster that got broken during machine migration.
> - Identify the broken cluster components and investigate what caused to break those components.
> - The decommissioned cluster used **an external etcd server**.
> - Next, **fix the configuration of all broken cluster components**.
> - Ensure to **restart all necessary services and components** for changes to take effect.
> - Finally, ensure the cluster, single node and all pods are Ready.

### 어떤 단서부터 읽을까?

`decommissioned`는 사용을 중단했다는 뜻이다. **외부 etcd를 사용한 쪽은 이전 클러스터다.** 새 서버에서도 API 서버가 그 주소로 접속을 시도하고 있지 않은지 확인하자.

| 지문에서 찾을 표현 | 실제로 할 일 |
| --- | --- |
| `kubeadm provisioned` | kubeadm이 만든 컨트롤 플레인 설정 파일을 찾는다. |
| `migrated to a new machine` | 새 서버에서 유효한 주소와 자원을 확인한다. |
| `an external etcd server` | 현재 etcd의 접속 주소와 API 서버에 남아 있는 주소를 비교한다. |
| `all broken cluster components` | API 서버 복구 후에도 문제가 남은 구성 요소를 찾는다. |
| `restart all necessary services` | 수정한 설정을 반영한다. 이번 실습에서는 kubelet을 재시작한다. |
| `single node and all pods are Ready` | 노드 한 대와 모든 네임스페이스의 파드가 준비됐는지 확인한다. |

> #### 지문과 실습 환경 구분하기
>
> - **지문에서 주어진 목표** · 장애 원인을 찾아 단일 노드 클러스터를 복구한다.
> - **실습 해설에서 확인한 수정 대상** · API 서버의 etcd 접속 주소와 스케줄러의 CPU 요청량이다.
> - **현장에서 읽어야 할 값** · 실제 etcd URL과 노드 CPU 용량이다. 지문에는 IP 주소나 CPU 비율이 적혀 있지 않다.

## Part 2. 핵심 개념

### etcd 주소 하나가 왜 파드 조회에 영향을 줄까?

**컨트롤 플레인**은 클러스터의 상태를 관리하고 파드를 어디에 배치할지 결정하는 구성 요소들의 모음이다. 그중 `kube-apiserver`는 요청을 받는 창구이고, `etcd`는 클러스터 상태를 저장하는 데이터베이스다.

```mermaid
flowchart LR
    accTitle: API 서버가 이전 외부 etcd 대신 현재 노드의 etcd에 연결되는 구조
    K["kubectl"]:::op --> A["API 서버"]:::cfg
    S["스케줄러"]:::op --> A
    A -.-> E["이전 etcd
사용 중단"]:::stop
    A --> N["현재 etcd
접속 대상"]:::ok
    classDef op fill:#e0edff,stroke:#3674ce,color:#103e82,stroke-width:1.5px
    classDef cfg fill:#eee9ff,stroke:#8761d6,color:#4a2686,stroke-width:1.5px
    classDef ok fill:#dcf8ee,stroke:#149174,color:#075b49,stroke-width:1.5px
    classDef stop fill:#ffe7e9,stroke:#d55367,color:#902137,stroke-width:1.5px
```

스케줄러(`kube-scheduler`)는 새 파드를 배치할 노드를 결정한다. `kubectl`과 스케줄러는 모두 API 서버를 통해 클러스터 정보를 읽는다. API 서버가 이전 etcd에 연결하려다 실패하면, 파드 조회와 새 파드 배치에 함께 문제가 생길 수 있다. 그래서 **API 서버가 어느 etcd를 바라보는지** 먼저 확인한다.

### API 서버가 응답하지 않아도 파일을 수정할 수 있는 이유

**정적 파드(Static Pod)**는 노드에서 실행되는 `kubelet`이 설정 파일을 읽어 직접 관리하는 파드다. 이 설정 파일을 **매니페스트(manifest)**라고 한다. kubeadm 환경에서 이번에 볼 파일은 다음 세 개다.

```text
/etc/kubernetes/manifests/
├── etcd.yaml              현재 etcd의 접속 주소 확인
├── kube-apiserver.yaml    API 서버가 사용할 etcd 주소 수정
└── kube-scheduler.yaml    스케줄러의 CPU 요청량 수정
```

첫 번째 파일은 **읽고**, 두 번째와 세 번째 파일은 **고친다**. `kubectl edit`은 API 서버를 통해 동작하므로 이 상황에서는 노드의 파일을 `sudo vi`로 연다.

### CPU 요청량 100m은 언제 10%일까?

**CPU 요청량(request)**은 컨테이너가 필요하다고 선언한 CPU 양이다. `m`은 밀리CPU 단위이며 `1 CPU = 1000m`이다. `100m`은 CPU 한 개의 10%다.

실습 파일에는 스케줄러에 워커 노드 자원의 10%를 할당하라는 주석이 있다. 이 실습에는 노드가 한 대뿐이므로 그 노드의 CPU를 기준으로 계산한다.

| 노드의 전체 CPU | 밀리CPU로 환산 | 10%를 요청할 때 |
| --- | --- | --- |
| `1` | `1000m` | `100m` |
| `2` | `2000m` | `200m` |
| `4` | `4000m` | `400m` |

**10%는 이번 실습의 계산 조건이다.** 다른 문제에서는 지문과 파일 주석에 명시된 기준을 먼저 읽는다.

## Part 3. 명령어와 YAML 읽기

### 어디에서 실행되는 명령일까?

```bash
k get pod -A
sudo journalctl -u kubelet
```

`k`는 시험 환경에서 `kubectl`을 줄여 쓰는 별칭이다. 두 명령의 차이를 알아두면 첫 명령이 실패해도 다음 작업을 이어갈 수 있다.

| 명령어 | 읽는 법 | API 서버 연결 |
| --- | --- | --- |
| `k get pod -A` | `get pod`로 파드를 조회한다. `-A`는 모든 네임스페이스를 포함한다. | 필요 |
| `sudo journalctl -u kubelet` | 관리자 권한으로 시스템 로그를 연다. `-u`는 지정한 서비스의 로그만 보여 준다. | 불필요 |
| `sudo vi 파일경로` | 관리자 권한으로 노드의 파일을 편집한다. | 불필요 |
| `k describe nodes` | 노드별 상세 정보에서 CPU 용량을 읽는다. | 필요 |
| `sudo systemctl restart kubelet` | 현재 노드의 kubelet 서비스를 다시 시작한다. | 불필요 |

`-A`를 생략하면 현재 네임스페이스의 파드만 보인다. 이 문제에서는 `kube-system`의 컨트롤 플레인 파드까지 한 번에 확인해야 한다.

### 비슷한 이름의 주소 구별하기

```bash
sudo grep -- '--advertise-client-urls' /etc/kubernetes/manifests/etcd.yaml
```

`grep`은 파일에서 특정 문자열이 들어 있는 줄을 찾는다. 앞의 `--`는 옵션이 끝났다는 표시다. 덕분에 뒤의 `--advertise-client-urls`를 검색할 문자열로 읽는다. 파일을 직접 열어 찾았다면 이 명령은 생략해도 된다.

> #### 주소를 옮기는 방향
>
> | 파일 속 옵션 | 의미 |
> | --- | --- |
> | `etcd.yaml`의 `--advertise-client-urls` | etcd가 클라이언트에게 알려 주는 접속 URL |
> | `kube-apiserver.yaml`의 `--advertise-address` | API 서버가 자신의 주소로 알리는 IP |
> | **`kube-apiserver.yaml`의 `--etcd-servers`** | **API 서버가 etcd에 접속할 때 사용할 URL** |

API 서버는 etcd의 클라이언트다. 따라서 첫 번째 줄에서 등호 오른쪽의 URL을 읽고 세 번째 줄에 넣는다. 두 번째 줄은 그대로 둔다.

### 스케줄러 YAML에서 수정할 위치

```yaml
spec:
  containers:
    - name: kube-scheduler
      resources:
        requests:
          cpu: 100m
```

이 예시는 기존 파일에서 필요한 부분만 발췌했다. `containers` 목록에서 `name: kube-scheduler`인 항목을 찾고, 그 안의 `resources.requests.cpu` 값만 수정한다. `limits.cpu`는 CPU 사용 상한을 정하는 별도 항목이다.

## Part 4. 문제 해결 전략

### 파드 목록이 안 보일 때 다음 순서 정하기

```mermaid
flowchart TD
    accTitle: API 서버 연결을 먼저 복구한 뒤 스케줄러 CPU 요청량을 수정하는 순서
    A["파드와 로그 확인"]:::op --> B["두 파일의 etcd 주소 비교"]:::cfg
    B --> C["이전 주소가 남아 있으면
현재 etcd URL로 수정"]:::cfg
    C --> D{"노드 정보가
조회되는가?"}:::check
    D -->|아니요| E["설정 재확인
필요시 재시작"]:::stop
    E --> D
    D -->|예| F["CPU 확인 후
요청량 수정"]:::op
    F --> G["kubelet 재시작
노드와 파드 Ready 확인"]:::ok
    classDef op fill:#e0edff,stroke:#3674ce,color:#103e82,stroke-width:1.5px
    classDef cfg fill:#eee9ff,stroke:#8761d6,color:#4a2686,stroke-width:1.5px
    classDef check fill:#fff1cc,stroke:#cc8118,color:#82410c,stroke-width:1.5px
    classDef stop fill:#ffe7e9,stroke:#d55367,color:#902137,stroke-width:1.5px
    classDef ok fill:#dcf8ee,stroke:#149174,color:#075b49,stroke-width:1.5px
```

**`k describe nodes`로 CPU 용량을 읽으려면 API 서버가 먼저 응답해야 한다.** 이 순서를 기억하면 `k describe nodes`가 실패했을 때 스케줄러에 임의의 값을 넣는 실수를 줄일 수 있다.

> #### 시간을 아끼는 판단 기준
>
> - **조회 실패** · 같은 명령을 반복하기 전에 노드에서 kubelet 로그를 읽고 두 파일의 etcd 주소를 비교한다.
> - **조회 성공** · `describe` 출력에서 `Capacity`를 찾는다. CPU 요청량을 계산한 뒤 스케줄러 파일을 수정한다.
> - **설정 반영** · 마지막에 노드 상태와 파드의 준비 상태를 각각 확인할 시간을 남긴다.

## Part 5. 공식 문서 탐색

문제의 **Quick Reference → ETCD**를 먼저 연다. 페이지 안에서 `--etcd-servers`를 검색하면 근처에서 `--advertise-client-urls`도 찾을 수 있다.

| 궁금한 점 | 문서에서 찾을 영어 |
| --- | --- |
| 정적 파드 파일은 어디에 있을까? | [kubeadm Implementation details](https://kubernetes.io/docs/reference/setup-tools/kubeadm/implementation-details/)에서 `/etc/kubernetes/manifests` |
| 두 주소가 어떻게 연결될까? | [Operating etcd clusters for Kubernetes](https://kubernetes.io/docs/tasks/administer-cluster/configure-upgrade-etcd/)에서 `--etcd-servers` |
| 파일을 저장하면 누가 반영할까? | [Create static Pods](https://kubernetes.io/docs/tasks/configure-pod-container/static-pod/)에서 `periodically scans` |
| `100m`은 몇 CPU일까? | [Resource Management for Pods and Containers](https://kubernetes.io/docs/concepts/configuration/manage-resources-containers/)에서 `CPU resource units` |

**문서 적용 연습** · 공식 예시에는 `http://$PRIVATE_IP:2379`가 있다. 실습 파일에는 `--advertise-client-urls=https://172.17.0.1:2379`가 있다. API 서버에 어떤 한 줄을 쓸까?

> **정답 및 해설** · `--etcd-servers=https://172.17.0.1:2379`를 쓴다. 문서에서 옵션 이름을 찾고, 접속 방식과 주소는 현재 환경에서 읽는다. 여기서는 `https://`까지 옮겨야 한다.

시험 중에는 문제의 Quick Reference와 시험 브라우저의 Kubernetes 문서 자체 검색을 이용한다. 외부 검색 결과는 열지 않는다. [Linux Foundation 허용 자료](https://docs.linuxfoundation.org/tc-docs/certification/certification-resources-allowed) · [시험 환경의 k 별칭](https://docs.linuxfoundation.org/tc-docs/certification/tips-cka-and-ckad)

2026년 12월 30일 확인 기준으로 [CKA 시험 환경](https://docs.linuxfoundation.org/tc-docs/certification/faq-cka-ckad-cks)은 v1.37, [Kubernetes 최신 릴리스](https://kubernetes.io/releases/)는 v1.38.0이다. 이 문제는 [CKA 커리큘럼](https://github.com/cncf/curriculum/blob/main/cka/README.md)의 Troubleshooting 영역 중 클러스터 구성 요소 장애 해결에 해당한다.

## Part 6. 실전 풀이

문제에서 지정한 호스트에 접속한다. 아래의 파일 경로와 서비스 명령은 모두 이 노드에서 사용한다.

```bash
ssh cka0001
```

### 1단계. 모든 파드의 상태와 kubelet 로그 확인

```bash
k get pod -A
sudo journalctl -u kubelet
```

파드 목록이 보이면 `kube-system`에서 `kube-apiserver`와 `kube-scheduler`로 시작하는 파드의 상태를 본다. 조회가 실패해도 바로 두 번째 명령을 실행할 수 있다.

로그 화면에서 `G`를 눌러 최근 기록으로 이동한다. API 서버 연결 실패나 특정 컨테이너가 반복해서 시작에 실패한 흔적을 찾는다. 확인 후 `q`로 나온다.

**연결 오류만으로는 원인이 확정되지 않는다.** 이전 클러스터가 외부 etcd를 사용했다는 단서에 따라 현재 설정을 대조한다.

### 2단계. 현재 etcd 주소를 읽고 API 서버 수정

먼저 새 서버의 `etcd.yaml`에서 클라이언트 접속 URL을 찾는다.

```bash
sudo grep -- '--advertise-client-urls' /etc/kubernetes/manifests/etcd.yaml
```

실습 해설의 예시 출력이다.

```text
- --advertise-client-urls=https://172.17.0.1:2379
```

등호 오른쪽의 `https://172.17.0.1:2379`를 복사한다. 이제 API 서버 파일을 연다.

```bash
sudo vi /etc/kubernetes/manifests/kube-apiserver.yaml
```

`/etcd-servers`를 입력하고 Enter를 누른다. 아래 두 줄은 한 항목의 수정 전후다. 기존 줄의 등호 오른쪽만 바꾼다.

```diff
-    - --etcd-servers=https://192.168.56.41:2379
+    - --etcd-servers=https://172.17.0.1:2379
```

편집할 때는 `i`를 누른다. 수정이 끝나면 `Esc`를 누르고 `:wq`로 저장한다. `--advertise-address=192.168.56.40`은 API 서버 자신의 주소이므로 유지한다.

> #### 2026년 5월 15일 해설 업데이트
>
> - **주소 선택** · `127.0.0.1:2379`로 일괄 변경하지 않는다. 이 실습에서는 `etcd.yaml`에 적힌 `https://172.17.0.1:2379`를 사용한다.
> - **파일 확인** · 다른 환경에서 `etcd.yaml`이 보이지 않으면 예시 IP를 넣기 전에 현재 etcd가 어디에서 실행되는지 확인한다.

### 3단계. 노드의 CPU를 확인하고 스케줄러 수정

API 서버가 다시 시작할 시간을 잠시 준 뒤 노드 정보를 조회한다.

```bash
k describe nodes
```

**여전히 연결이 안 된다면** 방금 저장한 URL과 들여쓰기를 먼저 확인한다. 실습 환경에서 변경이 반영되지 않았다면 이 시점에 `sudo systemctl restart kubelet`을 실행하고 잠시 뒤 다시 조회한다.

노드의 전체 CPU가 1개인 예시다.

```text
Capacity:
  cpu:                1
```

이제 스케줄러의 설정 파일을 연다.

```bash
sudo vi /etc/kubernetes/manifests/kube-scheduler.yaml
```

`/requests:`를 검색하고 `kube-scheduler` 컨테이너의 CPU 설정 근처에 있는 주석을 읽는다.

```yaml
resources:
  requests:
    # It is recommended to allocate kube-scheduler's resources to 10% of the worker node's resources.
    cpu: 100m
```

위 예시에서는 `1 CPU × 10% = 0.1 CPU = 100m`이다. 기존 `cpu:` 값만 고치고 저장한다. 컨테이너 이미지와 다른 설정은 유지한다.

> #### 어느 숫자를 읽어야 할까?
>
> - **Capacity** · 노드의 전체 용량이다. 여기서는 전체 CPU의 10%를 계산하므로 이 값을 사용한다.
> - **Allocatable** · 파드에 할당할 수 있는 양이다. 문제가 할당 가능 CPU를 기준으로 지정하면 이 값을 사용한다.
> - **실습 복원값** · 강의 테스트 환경의 원래 요청량은 `100m`이다. 전체 CPU가 `2`인 노드에서 10%를 요구하면 `200m`을 쓴다.

### 4단계. kubelet 재시작

```bash
sudo systemctl restart kubelet
```

일반적으로 [kubelet은 정적 파드 파일의 변경을 주기적으로 확인한다](https://kubernetes.io/docs/tasks/configure-pod-container/static-pod/). 2026년 5월 15일 해설에서는 변경 사항이 자동으로 반영되지 않는 환경을 설명한다. **이번 실습에서는 두 파일을 수정한 뒤 kubelet 재시작까지 진행한다.**

### 5단계. 단일 노드와 전체 파드의 준비 상태 확인

```bash
kubectl get nodes
kubectl get pod -A
```

| 확인 대상 | 완료 기준 |
| --- | --- |
| API 서버 | 두 조회 명령이 정상적으로 응답한다. |
| 단일 노드 | 노드가 한 대이고 `STATUS`가 `Ready`다. |
| 전체 파드 | 모든 네임스페이스에서 실행 중이어야 하는 파드의 `READY`가 `1/1`, `2/2`처럼 모두 채워져 있다. |

`STATUS`가 `Running`이어도 `READY`가 `0/1`이면 아직 준비된 컨테이너가 없다. 재시작 직후라면 잠시 기다렸다가 다시 확인한다. 계속 `0/1`이면 해당 파드 이름을 기준으로 kubelet 로그를 다시 살핀다.

## Part 7. 능동적 복습

**1. `kubectl`이 API 서버에 접속하지 못한다. 정적 파드 설정은 어떻게 확인할 수 있을까?**

> **정답 및 해설** · 지정된 호스트에서 `sudo journalctl -u kubelet`으로 로그를 보고 `/etc/kubernetes/manifests/`를 연다. 로그와 파일은 노드에서 직접 읽을 수 있다.

**2. `--advertise-client-urls`와 `--etcd-servers` 중 어느 쪽을 먼저 읽을까?**

> **정답 및 해설** · `etcd.yaml`의 `--advertise-client-urls`를 먼저 읽는다. 접속을 받는 etcd가 알려 준 URL을 접속하는 쪽인 API 서버의 `--etcd-servers`에 넣는다.

**3. 스케줄러 요청량을 정하기 전에 API 서버부터 복구하는 이유를 설명해 보자.**

> **정답 및 해설** · 요청량을 계산하려면 노드의 CPU 용량이 필요하다. `k describe nodes`도 API 서버에 질의하므로 먼저 API 서버가 응답해야 한다.

## Part 8. 실전 훈련

각 문제를 읽고 **어느 파일에서 무엇을 읽고, 어디에 쓸지** 먼저 말해 보자.

### 훈련 1. 영어 단서에서 파일 떠올리기

`The decommissioned cluster used an external etcd server.`

이 문장을 읽고 새 서버에서 나란히 비교할 파일 두 개와 각 옵션 이름을 떠올려 보자.

#### 정답 및 해설

| 순서 | 파일 | 옵션 |
| --- | --- | --- |
| ① 현재 접속 주소 확인 | `etcd.yaml` | `--advertise-client-urls` |
| ② 이전 주소가 남았는지 확인 | `kube-apiserver.yaml` | `--etcd-servers` |

`decommissioned`가 과거 환경을 가리킨다는 것을 알아차리면 새 주소를 어디서 읽을지 정할 수 있다.

### 훈련 2. 바꿀 한 줄 고르기

다음은 두 파일에서 가져온 일부다. 현재 etcd에 연결하려면 어느 줄을 어떻게 바꿀까?

```text
etcd.yaml
  - --advertise-client-urls=https://10.0.0.8:2379

kube-apiserver.yaml
  - --advertise-address=10.0.0.8
  - --etcd-servers=https://10.0.0.9:2379
```

#### 정답 및 해설

`kube-apiserver.yaml`에서 마지막 줄만 아래와 같이 바꾼다.

```yaml
- --etcd-servers=https://10.0.0.8:2379
```

`--advertise-address`는 API 서버의 주소다. 이 문제에서 옮길 값은 etcd가 알려 준 `https://`부터 포트까지의 URL 전체다.

### 훈련 3. CPU 요청량 채우기

노드의 `Capacity`에 `cpu: 2`가 보인다. 주석은 전체 CPU의 10%를 스케줄러에 요청하라고 한다. 두 빈칸을 채워 보자.

```text
resources:
  ________:
    cpu: ____
```

#### 정답 및 해설

```yaml
resources:
  requests:
    cpu: 200m
```

`2 CPU = 2000m`이므로 10%는 `200m`이다. 요청량을 적는 위치는 `resources.requests.cpu`다. `100m`을 넣으면 이 노드 전체 CPU의 5%만 요청하게 된다.

### 훈련 4. 풀이 중간에 막혔을 때 순서 정하기

API 서버 파일을 수정했지만 `k describe nodes`가 계속 연결 오류를 반환한다. 스케줄러 파일에는 CPU를 노드 자원의 10%로 맞추라는 주석이 있다. 다음 세 작업의 순서를 정해 보자.

- **A** · 스케줄러의 CPU 요청량을 계산해 수정한다.
- **B** · etcd URL과 YAML을 다시 확인하고 변경이 반영되지 않았다면 kubelet을 재시작한다.
- **C** · API 서버가 응답하면 노드의 CPU 용량을 읽는다.

#### 정답 및 해설

**B → C → A** 순서다. 지금 부족한 정보는 노드 CPU 용량이다. 먼저 노드 정보를 조회할 수 있도록 API 서버 연결부터 복구해야 한다.

### 훈련 5. 지문만 보고 풀기

> You must connection to the correct host.  
> Failure to do so may result in a zero score.

```text
[candidate@base] $ ssh cka0001
```

**TASK**

> A kubeadm provisioned cluster was migrated to a new machine. Requires configuration changes to run successfully.
>
> - We need fix a single-node cluster that got broken during machine migration.
> - Identify the broken cluster components and investigate what caused to break those components.
> - The decommissioned cluster used an external etcd server.
> - Next, fix the configuration of all broken cluster components.
> - Ensure to restart all necessary services and components for changes to take effect.
> - Finally, ensure the cluster, single node and all pods are Ready.

#### 정답 및 해설

**① 지정된 노드에서 파드 상태와 로그 확인**

```bash
ssh cka0001
k get pod -A
sudo journalctl -u kubelet
```

**② 현재 etcd URL을 읽고 API 서버 파일 수정**

```bash
sudo grep -- '--advertise-client-urls' /etc/kubernetes/manifests/etcd.yaml
sudo vi /etc/kubernetes/manifests/kube-apiserver.yaml
```

조회한 값이 `https://172.17.0.1:2379`인 경우 다음 한 줄로 맞춘다.

```yaml
- --etcd-servers=https://172.17.0.1:2379
```

**③ 노드 CPU를 확인하고 스케줄러 파일 수정**

```bash
k describe nodes
sudo vi /etc/kubernetes/manifests/kube-scheduler.yaml
```

첫 명령이 계속 실패하면 API 서버 설정을 재확인하고 필요할 때 kubelet을 먼저 재시작한다. 전체 CPU가 1개이고 주석이 10%를 요구하는 경우 수정 결과는 다음과 같다.

```yaml
resources:
  requests:
    cpu: 100m
```

**④ 변경 사항 반영 후 노드와 파드 확인**

```bash
sudo systemctl restart kubelet
kubectl get nodes
kubectl get pod -A
```

API 서버가 응답하고, 단일 노드가 `Ready`이며, 모든 파드의 준비 상태가 정상인지 확인한다.

## Part 9. 최종 복습

> #### 지문을 읽고 떠올릴 세 가지
>
> - **이전 서버** · 사용이 끝난 외부 etcd 주소가 API 서버 파일에 남아 있는지 살핀다.
> - **새 서버** · 현재 etcd URL은 `etcd.yaml`에서, CPU 용량은 `k describe nodes`에서 읽는다.
> - **복구 완료** · kubelet을 재시작한 뒤 노드의 `STATUS`와 파드의 `READY`를 각각 확인한다.

- [ ] 지정된 `cka0001`에 접속해 전체 파드 상태와 kubelet 로그를 확인했다.
- [ ] 현재 etcd의 클라이언트 URL과 API 서버의 `--etcd-servers`가 일치한다.
- [ ] 스케줄러의 `resources.requests.cpu`가 노드 용량과 주석의 조건에 맞는다.
- [ ] `sudo systemctl restart kubelet`으로 실습 해설의 재시작 단계를 수행했다.
- [ ] `kubectl get nodes`에서 단일 노드가 `Ready`다.
- [ ] `kubectl get pod -A`에서 전체 파드의 준비 상태를 확인했다.

**한 문장 복습** · 서버 이전 문제에서는 현재 etcd 주소를 찾아 API 서버를 복구하고, 새 노드의 CPU 용량을 읽어 스케줄러 요청량을 맞춘다.
