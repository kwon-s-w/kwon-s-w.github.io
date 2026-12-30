---
title: "[CKA] Sidecar"
description: "공유 볼륨과 사이드카를 이용해 기존 앱의 파일 로그를 kubectl logs로 읽습니다."
pubDate: "2026-12-30"
slug: "cka-sidecar"
topic: "cloud-native/kubernetes/cka"
category: "CKA"
tags: []
draft: false
---

# CKA 실전 5-2 | Sidecar로 파일 로그를 kubectl logs에서 읽기

`myapp`은 2초마다 `logging`을 기록한다. 그런데 `kubectl logs`로 이 컨테이너를 조회하면 그 문장이 보이지 않는다. 로그는 어디로 갔을까?

```bash
echo "logging" >> /var/log/synergy-deployment.log
```

단서는 **`>>`**다. `echo`의 출력이 이 기호를 통해 파일 끝에 추가된다. 기존 앱을 그대로 두고, 같은 파드에 **파일을 읽어 표준 출력으로 내보내는 컨테이너**를 하나 추가해 보자.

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

**Quick Reference** · [Sidecar](https://kubernetes.io/docs/concepts/workloads/pods/sidecar-containers/) · [InitContainer](https://kubernetes.io/docs/concepts/workloads/pods/init-containers/) · [Logging](https://kubernetes.io/docs/concepts/cluster-administration/logging/)

> You must connection to the correct host.  
> Failure to do so may result in a zero score.

```text
[candidate@base] $ ssh cka0001
```

**TASK**

> A legacy app needs to be integrated into the Kubernetes built-in logging architecture (i.e. `kubectl logs`). Adding a streaming co-located container is a good and common way to accomplish this requirement.
>
> Update the existing **Deployment synergy-deployment**, adding a co-located container named **sidecar** using the image **busybox:stable** to the existing Pod.
>
> The new co-located container has to run the following command:
>
> `/bin/sh -c "tail -n+1 -f /var/log/synergy-deployment.log"`
>
> Use a **Volume** mounted at `/var/log` to make the log file `synergy-deployment.log` available to the co-located container.
>
> Do not modify the specification of the existing container other than adding the required.
>
> **Hint:** Use a shared volume to expose the log file between the main application container and the sidecar

### 기존 컨테이너를 유지하면서 무엇을 추가할까?

`co-located`는 여기서 **같은 파드 안에 함께 둔다**는 뜻이다. 지문의 `Update the existing Deployment`를 읽으면 편집 대상도 정해진다. 기존 Deployment 안에서 파드를 만드는 설정인 **파드 템플릿**을 고친다.

| 지문의 단서 | YAML에서 할 일 |
| --- | --- |
| `existing Deployment synergy-deployment` | `synergy-deployment`의 `spec.template.spec`을 찾는다. |
| `container named sidecar` | `containers` 목록에 `- name: sidecar`를 추가한다. |
| `busybox:stable` | 새 컨테이너의 `image`에 태그까지 적는다. |
| `run the following command` | 새 컨테이너의 `command`에 셸과 `tail` 명령을 넣는다. |
| `Volume mounted at /var/log` | 파드에 볼륨을 하나 정의하고 두 컨테이너의 `/var/log`에 연결한다. |
| `Do not modify ... existing container` | 기존 컨테이너에는 공유에 필요한 `volumeMounts`만 추가한다. |

> #### 지문에서 정한 이름과 풀이에서 정한 이름
>
> - **`sidecar`** · 지문이 지정한 새 컨테이너 이름이다. 로그를 조회할 때도 이 이름을 쓴다.
> - **`myapp`** · 해설에 나온 기존 컨테이너 이름이다. 실제 편집 화면에서는 원래 이름을 유지한다.
> - **`data`** · 해설에서 정한 공유 볼륨 이름이다. 볼륨을 정의하는 곳 한 군데와 연결하는 곳 두 군데에서 동일하게 쓴다.

## Part 2. 핵심 개념

### 로그 파일이 어떻게 kubectl logs에 나타날까?

**사이드카(Sidecar)**는 같은 파드에서 메인 컨테이너를 도와주는 컨테이너다. 여기서는 메인 앱이 파일에 쓴 내용을 읽고 그 내용을 자신의 표준 출력으로 보낸다.

```mermaid
flowchart LR
    accTitle: myapp이 공유 파일에 기록하고 sidecar가 읽어 표준 출력으로 보내는 흐름
    A["myapp
파일 쓰기"]:::op --> V["공유 볼륨
data"]:::cfg
    V --> B["sidecar
표준 출력"]:::ok
    classDef op fill:#e0edff,stroke:#3674ce,color:#103e82,stroke-width:1.5px
    classDef cfg fill:#eee9ff,stroke:#8761d6,color:#4a2686,stroke-width:1.5px
    classDef ok fill:#dcf8ee,stroke:#149174,color:#075b49,stroke-width:1.5px
```

**표준 출력(stdout)**은 프로세스가 실행 결과를 내보내는 기본 통로다. Kubernetes는 컨테이너의 표준 출력과 표준 오류를 로그로 수집한다. `kubectl logs`가 컨테이너 내부의 모든 로그 파일을 찾아 읽어 주지는 않는다.

이 문제에서 `logging` 한 줄이 보이기까지 다음 과정을 거친다.

1. `myapp`이 `/var/log/synergy-deployment.log`에 `logging`을 쓴다.
2. `sidecar`에서 실행 중인 `tail`이 같은 파일에 추가된 줄을 읽는다.
3. `tail`이 읽은 줄을 표준 출력으로 보낸다. 이제 `kubectl logs`에서 **`sidecar`를 지정하면** 그 줄이 보인다.

### 같은 파드인데 왜 볼륨까지 필요할까?

두 컨테이너에 `/var/log`라는 경로가 똑같이 있어도 각자 자기 파일 시스템을 사용한다. 예를 들어 옆 컨테이너에 같은 이름의 빈 디렉터리가 있어도 `myapp`이 만든 파일은 그곳에 생기지 않는다.

**볼륨(Volume)**은 파드가 컨테이너에 제공하는 저장 공간이다. 그 공간을 컨테이너의 특정 경로에 연결하는 일을 **마운트(mount)**라고 한다.

| 설정 | `myapp`이 추가한 한 줄을 `sidecar`가 볼 수 있을까? |
| --- | --- |
| 두 컨테이너 모두 `/var/log` 경로만 사용 | 각자 별도 디렉터리를 사용하므로 볼 수 없다. |
| `sidecar`에만 `data`를 마운트 | `myapp`은 여전히 자기 디렉터리에 쓰므로 볼 수 없다. |
| 두 컨테이너 모두 `data`를 `/var/log`에 마운트 | 같은 볼륨의 같은 파일을 읽고 쓰므로 볼 수 있다. |

### emptyDir을 선택하는 이유

`emptyDir`은 파드가 노드에 배치될 때 빈 디렉터리로 시작하는 볼륨이다. 같은 파드 안의 컨테이너들이 공유할 수 있고, 파드가 노드에서 제거되면 데이터도 사라진다.

이번 요구사항은 **파드가 실행되는 동안 두 컨테이너가 같은 로그 파일을 사용하는 것**이다. 그래서 `emptyDir: {}` 한 개로 충분하다. `{}`는 추가 설정 없이 기본값을 사용한다는 뜻이다.

## Part 3. 명령어와 YAML 읽기

### Deployment 안에서 어디를 고칠까?

```bash
kubectl edit deploy synergy-deployment
```

| 구성 요소 | 의미 |
| --- | --- |
| `kubectl edit` | 현재 리소스의 YAML을 편집기로 열고 저장한 변경을 서버에 반영한다. |
| `deploy` | `deployment`의 약어다. |
| `synergy-deployment` | 수정할 기존 Deployment의 이름이다. |

지문에는 네임스페이스가 따로 지정되어 있지 않다. 해설처럼 현재 네임스페이스에서 실행한다.

### volumes와 volumeMounts의 위치

Deployment YAML에는 `spec`이 여러 번 등장한다. **`template` 안에 있는 `spec`**부터 찾으면 편하다.

```mermaid
flowchart TD
    accTitle: 파드에서 볼륨을 한 번 정의하고 두 컨테이너에 각각 마운트하는 YAML 구조
    P["spec.template.spec"]:::base --> C["containers"]:::op
    P --> V["volumes
emptyDir"]:::cfg
    C --> A["myapp"]:::op
    C --> B["sidecar"]:::op
    A --> M["volumeMounts
data → /var/log"]:::ok
    B --> N["volumeMounts
data → /var/log"]:::ok
    classDef base fill:#edf2f8,stroke:#718399,color:#24374e,stroke-width:1.5px
    classDef op fill:#e0edff,stroke:#3674ce,color:#103e82,stroke-width:1.5px
    classDef cfg fill:#eee9ff,stroke:#8761d6,color:#4a2686,stroke-width:1.5px
    classDef ok fill:#dcf8ee,stroke:#149174,color:#075b49,stroke-width:1.5px
```

> #### 들여쓰기 기준 세 쌍
>
> - **`containers`와 `volumes`** · 둘 다 파드 설정이므로 같은 깊이에 둔다.
> - **`- name: myapp`과 `- name: sidecar`** · 같은 목록의 두 항목이므로 앞의 `-`를 세로로 맞춘다.
> - **`image`와 `volumeMounts`** · 둘 다 개별 컨테이너 설정이므로 같은 깊이에 둔다.

### 셸 명령 한 줄을 YAML로 바꾸기

지문에서 실행하라고 한 명령이다.

```bash
/bin/sh -c "tail -n+1 -f /var/log/synergy-deployment.log"
```

YAML에서는 실행할 프로그램, 옵션, 셸이 실행할 문자열을 구분해 배열에 담는다.

```yaml
command: ['/bin/sh', '-c', 'tail -n+1 -f /var/log/synergy-deployment.log']
```

| 구성 요소 | 역할 |
| --- | --- |
| `/bin/sh` | 컨테이너 안에서 셸을 실행한다. |
| `-c` | 뒤의 문자열 전체를 셸 명령으로 실행한다. |
| `tail` | 파일 내용을 읽어 표준 출력으로 보낸다. |
| `-n+1` | 파일의 **첫 번째 줄부터** 출력한다. `+`가 빠진 `-n 1`은 마지막 한 줄만 출력한다. |
| `-f` | 파일 끝까지 읽은 후에도 기다리며 새로 추가되는 줄을 출력한다. |
| `/var/log/synergy-deployment.log` | 기존 앱이 쓰는 로그 파일의 전체 경로다. |

가령 `tail`이 시작될 때 파일에 이미 20줄이 있다면 `-n+1` 덕분에 첫 줄부터 20번째 줄까지 읽는다. 이후 21번째 줄이 추가되면 `-f` 덕분에 그 줄도 출력한다. [학습용 참고 자료 · BusyBox의 tail 옵션](https://busybox.net/downloads/BusyBox.html)

## Part 4. 문제 해결 전략

### 지문에서 먼저 찾을 것은 로그를 쓰는 경로다

기존 앱의 `command`에서 `>>` 오른쪽을 읽어 보자. 경로 하나에서 마운트 위치와 `tail`의 대상이 모두 나온다.

> #### 파일 경로 분해하기
>
> | 어떤 값이 필요한가? | 이 문제에서 사용할 값 |
> | --- | --- |
> | 공유할 디렉터리 | `/var/log` |
> | 앱이 쓰는 파일 이름 | `synergy-deployment.log` |
> | **`tail`이 읽을 전체 경로** | **`/var/log/synergy-deployment.log`** |

### 편집 화면에서 이동하는 순서

1. **기존 컨테이너를 찾는다.** `myapp`의 `command`를 읽고 그 아래에 `volumeMounts`를 추가한다.
2. **다음 컨테이너를 추가한다.** `- name: myapp`과 같은 열에서 `- name: sidecar`를 시작한다. 지문의 이미지와 명령을 넣고, 방금 작성한 `volumeMounts`를 복사한다.
3. **파드 설정으로 돌아온다.** `containers:`와 같은 열에서 `volumes:`를 시작하고 `data`라는 `emptyDir`을 정의한다.

저장하기 전에 **볼륨 정의 1개, 마운트 2개**를 찾아본다. 두 컨테이너 모두 같은 `name: data`를 참조한다면 공유할 공간이 하나로 연결된다.

### Quick Reference에 InitContainer도 있는데 어디에 넣을까?

일반적인 초기화 컨테이너는 작업을 끝내야 다음 단계로 넘어간다. `tail -f`는 파일을 계속 지켜보므로 일반 초기화 컨테이너로 실행하면 메인 앱의 시작을 막을 수 있다.

[Sidecar Containers 문서](https://kubernetes.io/docs/concepts/workloads/pods/sidecar-containers/)에는 `initContainers`에 `restartPolicy: Always`를 지정하는 방식도 나온다. 이번 지문은 같은 파드에서 로그를 계속 읽을 컨테이너를 요구한다. **제공된 해설대로 `containers`에 두 번째 항목을 추가한다.**

## Part 5. 공식 문서 탐색

이 문제에서 가장 먼저 열 문서는 Quick Reference의 **Logging**이다. `Streaming sidecar container`를 검색하면 파일에 기록하는 앱과 파일을 읽는 컨테이너가 볼륨을 공유하는 예시가 나온다.

| 막힌 부분 | 문서에서 찾을 영어 |
| --- | --- |
| 로그를 읽는 컨테이너 예시 | [Logging Architecture](https://kubernetes.io/docs/concepts/cluster-administration/logging/#streaming-sidecar-container)에서 `count-log-1`을 찾는다. |
| 빈 공유 볼륨 선언 | [Volumes](https://kubernetes.io/docs/concepts/storage/volumes/)에서 `emptyDir`을 찾는다. |
| 셸 명령을 YAML에 넣는 방법 | [Define a Command and Arguments](https://kubernetes.io/docs/tasks/inject-data-application/define-command-argument-container/)에서 `/bin/sh`를 찾는다. |
| 한 파드에서 컨테이너를 골라 로그 보기 | [kubectl logs](https://kubernetes.io/docs/reference/kubectl/generated/kubectl_logs/)에서 `-c CONTAINER`를 찾는다. |

**문서 적용 연습** · Logging 예시에는 `count-log-1`, `busybox:1.28`, `tail -n+1 -F /var/log/1.log`가 보인다. 이번 지문에 맞게 바꾸면 어떤 세 줄이 될까?

> **정답 및 해설** · 컨테이너 이름, 이미지 태그, 옵션의 대소문자와 파일 경로를 지문에 맞춘다. 공식 예시의 대문자 `-F`와 지문의 소문자 `-f`를 구분한다.

```yaml
- name: sidecar
  image: busybox:stable
  command: ['/bin/sh', '-c', 'tail -n+1 -f /var/log/synergy-deployment.log']
```

시험 중에는 Quick Reference와 Kubernetes 문서 자체 검색을 이용하고 외부 검색 결과는 열지 않는다. [Linux Foundation 허용 자료](https://docs.linuxfoundation.org/tc-docs/certification/certification-resources-allowed) · [시험 환경의 Tab 자동 완성](https://docs.linuxfoundation.org/tc-docs/certification/tips-cka-and-ckad)

2026년 12월 30일 확인 기준으로 [CKA 시험 환경](https://docs.linuxfoundation.org/tc-docs/certification/faq-cka-ckad-cks)은 v1.37, [Kubernetes 최신 릴리스](https://kubernetes.io/releases/)는 v1.38.0이다. 이 문제는 [CKA 커리큘럼](https://github.com/cncf/curriculum/blob/main/cka/README.md)의 Troubleshooting 영역 중 컨테이너 출력 스트림 관리에 해당한다.

## Part 6. 실전 풀이

먼저 지문에 지정된 호스트에 접속한다.

```bash
ssh cka0001
```

### 1단계. 기존 Deployment 수정

```bash
kubectl edit deploy synergy-deployment
```

편집기에서 `synergy-deployment.log`를 검색하면 로그를 쓰는 기존 컨테이너의 `command`를 찾을 수 있다. 아래는 수정 후의 **파드 템플릿 발췌본**이다. 기존 Deployment의 다른 필드와 앱의 이름, 이미지, 명령은 유지한다.

```yaml
spec:
  template:
    spec:
      containers:
        - name: myapp
          image: alpine:latest
          command: ['sh', '-c', 'while true; do echo "logging" >> /var/log/synergy-deployment.log; sleep 2; done']
          volumeMounts:
            - name: data
              mountPath: /var/log

        - name: sidecar
          image: busybox:stable
          command: ['/bin/sh', '-c', 'tail -n+1 -f /var/log/synergy-deployment.log']
          volumeMounts:
            - name: data
              mountPath: /var/log

      volumes:
        - name: data
          emptyDir: {}
```

위 예시에서 기존 `myapp`의 `command`까지는 원래 있던 내용이다. 추가하는 부분은 다음 세 군데다.

> #### 실제로 추가하는 부분
>
> - **기존 `myapp` 안** · `volumeMounts` 아래에 `name: data`와 `mountPath: /var/log`를 넣는다.
> - **`containers`의 두 번째 항목** · `sidecar`의 이름, 이미지, 명령, 마운트 설정을 넣는다. 셸 경로는 지문에 적힌 `/bin/sh`를 사용했다.
> - **`containers`와 같은 깊이** · `volumes` 아래에 `name: data`와 `emptyDir: {}`를 넣는다.

이미 `volumeMounts`나 `volumes`가 있으면 해당 목록에 항목을 추가한다. 같은 키를 두 번 쓰면 기존 설정을 잃을 수 있다.

`vi`에서는 `Esc`를 누른 뒤 `:wq`로 저장하고 나온다. [`kubectl edit`](https://kubernetes.io/docs/reference/kubectl/generated/kubectl_edit/)이 변경 사항을 서버에 반영하므로 별도로 `kubectl apply`를 실행할 필요가 없다. [Deployment의 파드 템플릿을 변경하면](https://kubernetes.io/docs/concepts/workloads/controllers/deployment/#updating-a-deployment) 새 설정을 사용하는 파드가 만들어진다.

### 2단계. sidecar가 출력하는 로그 확인

새 파드가 실행되면 `kubectl logs synergy-deployment-`까지 입력한 뒤 **Tab**을 눌러 파드 이름을 완성한다. 한 칸 띄우고 `sidecar`를 입력한다.

아래의 파드 이름 뒷부분은 예시다. 자동 완성 후보가 여러 개라면 `kubectl get pods`로 새로 생성된 파드의 이름과 `READY`가 `2/2`인지 확인한다.

```bash
kubectl logs synergy-deployment-7c9d6b8f54-k2m7p sidecar
```

`sidecar`는 로그를 읽을 컨테이너 이름이다. 공식 문서의 표기처럼 `-c sidecar`로 지정해도 된다. 파드 이름과 컨테이너 이름을 구분하기 어려울 때 유용하다.

**예상 출력**

```text
logging
logging
logging
```

`myapp`이 2초마다 파일에 기록한 내용이 `sidecar`의 로그에서 보이면 공유와 출력이 모두 동작한 것이다. 위 조회 명령은 현재까지 쌓인 로그를 보여 주고 종료된다. 파드 안의 `tail -f`는 계속 실행된다.

## Part 7. 능동적 복습

**1. 앱이 파일에 로그를 쓰는데 왜 기존 앱의 명령을 바꾸지 않을까?**

> **정답 및 해설** · 지문은 기존 컨테이너의 변경을 최소화하라고 한다. 기존 앱은 계속 파일에 쓰게 두고, 파일을 읽어 표준 출력으로 보내는 일을 `sidecar`에 맡긴다.

**2. YAML에 `name: data`가 몇 번 등장하며 각각 어디에 있을까?**

> **정답 및 해설** · 이 풀이에서는 세 번이다. 파드의 `volumes`에서 한 번 정의하고, `myapp`과 `sidecar`의 `volumeMounts`에서 한 번씩 참조한다.

**3. `tail -n+1 -f`에서 이미 기록된 줄과 앞으로 기록될 줄은 각각 어떤 옵션이 담당할까?**

> **정답 및 해설** · `-n+1`은 첫 줄부터 읽도록 시작점을 정한다. `-f`는 파일 끝에 도달한 이후에도 새로 들어오는 줄을 따라간다.

## Part 8. 실전 훈련

문제를 읽고 **보존할 부분, 추가할 부분, 두 컨테이너를 연결할 값**을 먼저 떠올려 보자.

### 훈련 1. 지문에서 수정 대상 정하기

`Update the existing Deployment synergy-deployment`와 `Do not modify the specification of the existing container other than adding the required.`를 읽었다. 어떤 명령으로 시작하고 기존 컨테이너에 어떤 항목만 추가할까?

#### 정답 및 해설

```bash
kubectl edit deploy synergy-deployment
```

기존 Deployment의 파드 템플릿을 연다. 원래 컨테이너의 `command`가 파일에 쓰고 있어도 그대로 둔다. 이 컨테이너에는 `volumeMounts`만 추가하면 된다.

### 훈련 2. 명령을 배열로 바꾸기

지문에 아래 명령이 주어졌다. `command`에 넣을 세 요소를 순서대로 적어 보자.

```bash
/bin/sh -c "tail -n+1 -f /var/log/synergy-deployment.log"
```

#### 정답 및 해설

```yaml
command: ['/bin/sh', '-c', 'tail -n+1 -f /var/log/synergy-deployment.log']
```

`-c` 바로 다음에 있는 문자열을 셸이 실행한다. 그래서 `tail`부터 로그 파일 경로까지 한 쌍의 따옴표 안에 묶는다.

### 훈련 3. 한쪽에서만 파일이 보이는 원인 찾기

파드에 `data`라는 `emptyDir`이 있다. `sidecar`에는 아래 설정을 넣었고 `myapp`에는 아무것도 추가하지 않았다. 두 컨테이너 모두 `/var/log/synergy-deployment.log`를 사용하는데도 로그가 공유되지 않는다. 어디를 고쳐야 할까?

```yaml
volumeMounts:
  - name: data
    mountPath: /var/log
```

#### 정답 및 해설

**`myapp`에도 위 `volumeMounts`를 추가한다.** 지금은 `sidecar`만 공유 볼륨을 보고 있다. 쓰는 쪽에도 같은 볼륨을 마운트해야 `myapp`이 쓴 파일을 읽을 수 있다.

### 훈련 4. 경로가 달라진 문제에 적용하기

다른 앱이 `/opt/app/logs/access.log`에 기록한다. 공유 볼륨 이름은 `app-logs`로 지정됐다. 두 컨테이너에 공통으로 들어갈 `volumeMounts`, 파드의 `volumes`, 사이드카의 `command`를 작성해 보자.

#### 정답 및 해설

**두 컨테이너에 각각 추가**

```yaml
volumeMounts:
  - name: app-logs
    mountPath: /opt/app/logs
```

**파드에 한 번만 추가**

```yaml
volumes:
  - name: app-logs
    emptyDir: {}
```

**사이드카의 실행 명령**

```yaml
command: ['/bin/sh', '-c', 'tail -n+1 -f /opt/app/logs/access.log']
```

`mountPath`에는 파일을 담는 디렉터리까지 적고, `tail`에는 `access.log`를 포함한 전체 경로를 적는다.

### 훈련 5. 지문만 보고 풀기

> You must connection to the correct host.  
> Failure to do so may result in a zero score.

```text
[candidate@base] $ ssh cka0001
```

**TASK**

> A legacy app needs to be integrated into the Kubernetes built-in logging architecture (i.e. `kubectl logs`). Adding a streaming co-located container is a good and common way to accomplish this requirement.
>
> Update the existing Deployment synergy-deployment, adding a co-located container named sidecar using the image busybox:stable to the existing Pod.
>
> The new co-located container has to run the following command:
>
> `/bin/sh -c "tail -n+1 -f /var/log/synergy-deployment.log"`
>
> Use a Volume mounted at `/var/log` to make the log file `synergy-deployment.log` available to the co-located container.
>
> Do not modify the specification of the existing container other than adding the required.
>
> Hint: Use a shared volume to expose the log file between the main application container and the sidecar

#### 정답 및 해설

**① 기존 Deployment 열기**

```bash
ssh cka0001
kubectl edit deploy synergy-deployment
```

**② 기존 컨테이너에 마운트를 추가하고, 사이드카와 공유 볼륨을 정의하기**

아래는 `spec.template.spec` 안의 구조다. 기존 앱의 필드를 보존하면서 세 곳에 추가한다.

```yaml
containers:
  - name: myapp
    image: alpine:latest
    command: ['sh', '-c', 'while true; do echo "logging" >> /var/log/synergy-deployment.log; sleep 2; done']
    volumeMounts:
      - name: data
        mountPath: /var/log

  - name: sidecar
    image: busybox:stable
    command: ['/bin/sh', '-c', 'tail -n+1 -f /var/log/synergy-deployment.log']
    volumeMounts:
      - name: data
        mountPath: /var/log

volumes:
  - name: data
    emptyDir: {}
```

**③ 저장 후 새 파드의 sidecar 로그 확인**

```bash
kubectl logs synergy-deployment-7c9d6b8f54-k2m7p sidecar
```

파드 이름은 `synergy-deployment-` 뒤에서 Tab으로 완성한다. 기존 앱이 기록한 `logging`이 사이드카의 출력에 나타나면 된다.

## Part 9. 최종 복습

> #### 지문을 읽고 떠올릴 세 가지
>
> - **`existing Deployment`** · `kubectl edit deploy synergy-deployment`로 기존 파드 템플릿을 연다.
> - **`shared volume`** · `emptyDir` 하나를 정의하고 두 컨테이너의 `/var/log`에 연결한다.
> - **`streaming`** · `sidecar`가 `tail -n+1 -f`로 파일의 첫 줄부터 읽고 새 줄도 계속 출력한다.

- [ ] 기존 앱의 이름, 이미지, 명령을 유지했다.
- [ ] `sidecar`를 기존 앱과 같은 `containers` 목록에 추가했다.
- [ ] 지문에 지정된 `busybox:stable`과 `/bin/sh -c` 명령을 사용했다.
- [ ] `volumes`의 `data`를 두 컨테이너가 모두 참조한다.
- [ ] 앱이 쓰는 파일과 `tail`이 읽는 파일의 경로가 일치한다.
- [ ] 새 파드의 `sidecar` 로그에서 `logging`을 확인했다.

**한 문장 복습** · 기존 앱이 공유 볼륨에 로그를 쓰면 사이드카가 같은 파일을 읽어 표준 출력으로 보내고, 그 결과를 `kubectl logs`로 읽는다.
