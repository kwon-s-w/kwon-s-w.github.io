---
title: "[CKA] CRI"
description: "Docker가 설치된 노드에 cri-dockerd를 설치하고 브리지 모듈과 커널 매개변수 네 가지를 설정합니다."
pubDate: "2027-01-02"
slug: "cka-cri"
topic: "cloud-native/kubernetes/cka"
category: "CKA"
tags: []
draft: false
---

# CKA 실전 6-2 | Docker가 설치된 노드에 cri-dockerd 설치하고 커널 매개변수 설정하기

Docker가 이미 설치된 서버에서 다음 두 명령을 실행한다. 파일 이름에는 `cri-dockerd`가 들어가는데, 두 번째 명령의 서비스 이름에는 마지막 `d`가 없다.

```bash
sudo dpkg -i ~/cri-dockerd_0.3.9.3-0.ubuntu-jammy_amd64.deb
sudo systemctl enable --now cri-docker.service
```

**`cri-dockerd`는 설치할 프로그램 이름이고 `cri-docker.service`는 그 프로그램을 실행하는 서비스 이름이다.** 지문도 설치할 패키지와 시작할 서비스를 구분해서 적어 두었다.

**목차**

1. [문제 분석](#part-1-문제-분석)
2. [핵심 개념](#part-2-핵심-개념)
3. [명령어와 설정 파일 읽기](#part-3-명령어와-설정-파일-읽기)
4. [문제 해결 전략](#part-4-문제-해결-전략)
5. [공식 문서 탐색](#part-5-공식-문서-탐색)
6. [실전 풀이](#part-6-실전-풀이)
7. [능동적 복습](#part-7-능동적-복습)
8. [실전 훈련](#part-8-실전-훈련)
9. [최종 복습](#part-9-최종-복습)

[지문만 보고 혼자 풀기](#훈련-5-지문만-보고-풀기)

## Part 1. 문제 분석

### 문제 원문

**Quick Reference** · [Container Runtimes](https://kubernetes.io/docs/setup/production-environment/container-runtimes/)

> You must connection to the correct host.  
> Failure to do so may result in a zero score.

```text
[candidate@base] $ ssh cka0001
```

**TASK**

> Prepare a Linux system for Kubernetes. Docker is already installed, but you need to configure it for kubeadm.
>
> Complete these tasks to prepare the system for Kubernetes:
>
> **1. Set up cri-dockerd:**
>
> - Install the Debian package `~/cri-dockerd_0.3.9.3-0.ubuntu-jammy_amd64.deb`
> - Debian packages are installed using `dpkg`.
> - Enable and start the **cri-docker** service.
>
> **2. Configure these system parameters:**
>
> - Set `net.bridge.bridge-nf-call-iptables` to `1`
> - Set `net.ipv6.conf.all.forwarding` to `1`
> - Set `net.ipv4.ip_forward` to `1`
> - Set `net.netfilter.nf_conntrack_max` to `131072`

```text
dpkg -i cri-dockerd_0.3.9.3-0.ubuntu-jammy_amd64.deb
```

### 이 문제는 어디에서 풀까?

`Prepare a Linux system`이라는 첫 문장이 작업 위치를 알려 준다. `cka0001`에 접속해서 **리눅스 노드의 패키지, 서비스, 커널 설정**을 변경하는 문제다.

| 지문에서 찾을 표현 | 실제로 할 일 |
| --- | --- |
| `Docker is already installed` | 기존 Docker를 사용한다. |
| `Install the Debian package ~/...deb` | 홈 디렉터리에 있는 파일을 `sudo dpkg -i`로 설치한다. |
| `Enable and start` | 다음 부팅 때 자동으로 시작하도록 설정하고 지금도 실행한다. |
| `cri-docker service` | `systemctl`로 제어할 서비스의 이름을 찾는다. |
| `Configure these system parameters` | 네 가지 커널 매개변수와 값을 설정 파일에 저장하고 적용한다. |

`for kubeadm`은 이 노드를 준비하는 목적을 설명한다. 지문에서 요구한 범위는 런타임 연결 준비와 시스템 매개변수 설정까지다. `kubeadm init`이나 `kubeadm join`은 실행하지 않는다.

## Part 2. 핵심 개념

### Docker가 있는데 왜 cri-dockerd를 추가할까?

**CRI(Container Runtime Interface)**는 노드에서 파드를 관리하는 `kubelet`이 컨테이너 런타임에 작업을 요청할 때 쓰는 표준 인터페이스다. 컨테이너 런타임은 컨테이너를 생성하고 실행하는 소프트웨어다.

Docker Engine은 Kubernetes의 CRI를 직접 제공하지 않는다. 그래서 `cri-dockerd`가 중간에서 kubelet의 요청을 Docker Engine이 처리할 수 있도록 전달한다.

```mermaid
flowchart LR
    accTitle: kubelet의 컨테이너 실행 요청을 cri-dockerd가 Docker Engine에 전달하는 구조
    K["kubelet
실행 요청"]:::op --> C["cri-dockerd
CRI 연결"]:::cfg
    C --> D["Docker
컨테이너 실행"]:::ok
    classDef op fill:#e0edff,stroke:#3674ce,color:#103e82,stroke-width:1.5px
    classDef cfg fill:#eee9ff,stroke:#8761d6,color:#4a2686,stroke-width:1.5px
    classDef ok fill:#dcf8ee,stroke:#149174,color:#075b49,stroke-width:1.5px
```

앞에서 학습한 CNI와 이름이 비슷하다. 가운데 글자의 의미를 떠올리면 두 문제를 구분하기 쉽다.

| 구분 | 핵심 단어 | 이 시리즈의 실습 |
| --- | --- | --- |
| CRI | `Runtime` · 컨테이너 실행 | Docker Engine과 연결할 `cri-dockerd` 설치 |
| CNI | `Network` · 파드 네트워크 | 파드 통신과 네트워크 정책을 지원하는 Calico 설치 |

### br_netfilter를 먼저 확인하는 이유

**커널 모듈**은 리눅스 커널에 필요한 기능을 추가하는 구성 요소다. `br_netfilter`는 리눅스의 가상 스위치 역할을 하는 브리지(bridge)를 지나는 패킷을 네트워크 필터링 기능으로 보낼 수 있게 한다.

이 문제의 첫 설정인 `net.bridge.bridge-nf-call-iptables`는 그 기능과 관련된 매개변수다. 모듈이 필요한 환경에서 `br_netfilter`가 로드되지 않았다면 매개변수 자체가 보이지 않을 수 있다.

> #### 모듈과 설정값은 따로 확인한다
>
> - **`br_netfilter`** · 브리지 트래픽에 필터링을 적용할 기능을 준비한다.
> - **`net.bridge.bridge-nf-call-iptables=1`** · 브리지를 지나는 IPv4 패킷을 iptables 규칙으로 처리하도록 켠다.

모듈이 이미 로드되어 있다는 말만으로 설정값이 `1`이라고 판단할 수는 없다. 모듈을 확인한 뒤 지문의 네 가지 설정을 적용한다.

### 숫자 1이 세 번, 131072가 한 번인 이유

**`sysctl`**은 실행 중인 커널의 설정을 조회하거나 바꾸는 도구다. 이번 지문은 기능 세 개를 켜고, 연결 추적에 사용할 항목 수의 상한을 지정한다.

| 매개변수 | 값 | 의미 |
| --- | --- | --- |
| `net.bridge.bridge-nf-call-iptables` | `1` | 브리지를 지나는 IPv4 패킷에 iptables 규칙 적용 |
| `net.ipv6.conf.all.forwarding` | `1` | 여러 네트워크 인터페이스 사이의 IPv6 패킷 전달 허용 |
| `net.ipv4.ip_forward` | `1` | 여러 네트워크 인터페이스 사이의 IPv4 패킷 전달 허용 |
| `net.netfilter.nf_conntrack_max` | `131072` | 커널이 추적할 수 있는 연결 항목 수의 상한 지정 |

**포워딩(forwarding)**은 한 인터페이스로 받은 패킷을 다른 인터페이스로 전달하는 동작이다. **연결 추적(conntrack)**은 커널이 통신의 상태를 기록하는 기능이다. `131072`는 이번 지문이 요구한 값이다.

## Part 3. 명령어와 설정 파일 읽기

### 로컬 패키지 설치

```bash
sudo dpkg -i ~/cri-dockerd_0.3.9.3-0.ubuntu-jammy_amd64.deb
```

| 구성 요소 | 역할 |
| --- | --- |
| `sudo` | 관리자 권한으로 뒤의 명령을 실행한다. |
| `dpkg` | Debian 계열 리눅스에서 패키지를 관리한다. |
| `-i` | 지정한 패키지 파일을 설치한다. |
| `~/` | 현재 로그인한 사용자의 홈 디렉터리다. |
| `.deb` | 설치할 Debian 패키지 파일의 확장자다. |

파일 이름이 길면 `sudo dpkg -i ~/cri-dockerd_`까지 입력하고 Tab으로 완성한다. 파일이 여러 개라면 지문이 지정한 버전을 선택한다.

### Enable과 start를 한 줄로 처리하기

```bash
sudo systemctl enable --now cri-docker.service
```

**systemd**는 리눅스에서 서비스의 시작과 종료 등을 관리한다. `systemctl`은 systemd에 작업을 요청하는 명령이다.

| 명령 | 지금 시작 | 다음 부팅 때 자동 시작 설정 |
| --- | --- | --- |
| `systemctl start` | O | 변경 없음 |
| `systemctl enable` | 변경 없음 | O |
| **`systemctl enable --now`** | **O** | **O** |

지문에서 `Enable and start` 두 동사를 만났으므로 `enable --now`가 맞는다. `.service`는 생략할 수 있어 `sudo systemctl enable --now cri-docker`로 적어도 같은 서비스가 대상이다.

> #### 마지막 d를 붙이는 위치
>
> - **패키지와 실행 파일** · `cri-dockerd`
> - **서비스** · `cri-docker.service`
> - **이름이 헷갈릴 때** · `systemctl list-unit-files 'cri-docker*.service'`로 실제 설치된 서비스 이름을 확인한다.

### 설정을 파일에 쓰고 커널에 반영하기

```bash
cat <<EOF | sudo tee /etc/sysctl.d/k8s.conf
net.bridge.bridge-nf-call-iptables=1
net.ipv6.conf.all.forwarding=1
net.ipv4.ip_forward=1
net.netfilter.nf_conntrack_max=131072
EOF
```

| 구성 요소 | 의미 |
| --- | --- |
| `cat <<EOF` | 다음 줄부터 닫는 `EOF` 직전까지 여러 줄을 입력받아 출력한다. |
| `\|` | 앞 명령의 출력을 뒤 명령의 입력으로 전달하는 파이프다. |
| `sudo tee` | 관리자 권한으로 입력 내용을 파일에 쓰고 화면에도 보여 준다. |
| `/etc/sysctl.d/k8s.conf` | 부팅할 때 읽을 커널 설정을 저장하는 파일이다. |
| 마지막 `EOF` | 여러 줄의 입력을 끝낸다. 앞뒤 공백 없이 한 줄에 단독으로 쓴다. |

`tee`가 화면에 보여 준 네 줄은 **파일에 쓴 내용**이다. 현재 커널에도 바로 반영하려면 이어서 `sudo sysctl --system`을 실행한다.

## Part 4. 문제 해결 전략

### 모듈이 이미 활성화되어 있다면 어디까지 생략할까?

```mermaid
flowchart TD
    accTitle: br_netfilter가 로드된 경우와 추가로 로드해야 하는 경우의 풀이 순서
    A["패키지 설치
서비스 활성화와 시작"]:::op --> B{"br_netfilter가
로드되어 있나?"}:::check
    B -->|예| C["그대로 진행"]:::ok
    B -->|아니요| D["모듈 로드
modprobe"]:::cfg
    C --> E["k8s.conf에
네 가지 값 저장"]:::op
    D --> E
    E --> F["sysctl --system
현재 커널에 적용"]:::ok
    classDef op fill:#e0edff,stroke:#3674ce,color:#103e82,stroke-width:1.5px
    classDef cfg fill:#eee9ff,stroke:#8761d6,color:#4a2686,stroke-width:1.5px
    classDef check fill:#fff1cc,stroke:#cc8118,color:#82410c,stroke-width:1.5px
    classDef ok fill:#dcf8ee,stroke:#149174,color:#075b49,stroke-width:1.5px
```

> #### 두 업데이트를 함께 읽는 방법
>
> - **2026년 9월 22일** · 매개변수를 설정하기 전에 `br_netfilter`가 로드되어 있는지 확인한다.
> - **2026년 11월 29일** · 업데이트된 실습 환경에서는 `br_netfilter`가 이미 로드되어 있다고 안내한다.
> - **실전 판단** · 확인 결과 모듈이 보이면 `modprobe`만 건너뛰고 `k8s.conf` 작성으로 넘어간다.

### 비슷한 매개변수의 철자를 구별하는 법

IPv4와 IPv6 모두 패킷을 전달하는 설정인데 매개변수 뒷부분이 다르다. 입력할 때 지문의 키를 한 줄씩 복사하면 실수를 줄일 수 있다.

```text
IPv4    net.ipv4.ip_forward
IPv6    net.ipv6.conf.all.forwarding
```

`net.bridge.bridge-nf-call-ip6tables`는 이번 지문에 없다. IPv6 관련 조건은 `net.ipv6.conf.all.forwarding=1`로 충족한다.

## Part 5. 공식 문서 탐색

먼저 문제의 Quick Reference에서 **Container Runtimes**를 연다. `Docker Engine`과 `net.ipv4.ip_forward`를 검색하면 이번 문제의 두 작업을 빠르게 찾을 수 있다.

| 막힌 부분 | 찾는 방법 |
| --- | --- |
| Docker와 Kubernetes를 연결할 프로그램 | [Container Runtimes](https://kubernetes.io/docs/setup/production-environment/container-runtimes/)에서 `cri-dockerd` 검색 |
| 설정 파일 작성과 반영 순서 | 같은 문서에서 `net.ipv4.ip_forward`를 검색한 뒤 `sysctl --system`까지 확인 |
| 패키지 설치 옵션 | 노드에서 `dpkg --help`를 열고 `--install` 확인 |
| 서비스 시작과 자동 시작을 동시에 설정 | 노드에서 `systemctl --help`를 열고 `--now` 확인 |

**문서 적용 연습** · Kubernetes 공식 문서 예시에서 `net.ipv4.ip_forward = 1`과 `sudo sysctl --system`을 찾았다. 이 두 줄만 따라 하면 지문의 커널 설정이 모두 끝날까?

> **정답 및 해설** · 공식 예시에서 파일 작성과 적용 순서를 참고한다. 지문이 요구한 브리지 필터링, IPv6 전달, 연결 추적 상한까지 포함해 총 네 줄을 저장한 뒤 한 번에 적용한다.

### 복습할 때 참고할 원본

- [Mirantis의 Debian 패키지 설치 규칙](https://github.com/Mirantis/cri-dockerd/blob/v0.3.9/packaging/deb/common/rules)과 [서비스 정의](https://github.com/Mirantis/cri-dockerd/blob/v0.3.9/packaging/systemd/cri-docker.service)를 보면 `cri-docker.service`가 `/usr/bin/cri-dockerd`를 실행하는 관계를 확인할 수 있다.
- [systemd의 sysctl.d 설명](https://www.freedesktop.org/software/systemd/man/latest/sysctl.d.html)에는 모듈을 로드한 뒤 커널 설정을 적용하는 예시가 있다. 설정값은 이 문제의 지문을 따른다.
- [리눅스 커널 IP 설정](https://docs.kernel.org/networking/ip-sysctl.html)과 [연결 추적 설정](https://docs.kernel.org/networking/nf_conntrack-sysctl.html)에서 `ip_forward`, `conf/all/forwarding`, `nf_conntrack_max`의 의미를 확인할 수 있다.

시험 중에는 [Linux Foundation 허용 자료](https://docs.linuxfoundation.org/tc-docs/certification/certification-resources-allowed)에 따라 제공된 Quick Reference, Kubernetes 문서와 시험 환경의 로컬 도움말을 이용한다. 위의 외부 원본 링크는 복습용이다.

2026년 12월 31일 확인 기준으로 [CKA 시험 환경](https://docs.linuxfoundation.org/tc-docs/certification/faq-cka-ckad-cks)은 Kubernetes v1.37, [Kubernetes 최신 릴리스](https://kubernetes.io/releases/)는 v1.38.0이다. 이 문제는 [CKA 커리큘럼](https://github.com/cncf/curriculum/blob/main/cka/README.md)의 Cluster Architecture, Installation & Configuration 영역 중 클러스터 인프라 준비와 CRI 이해에 해당한다.

## Part 6. 실전 풀이

먼저 지문이 지정한 호스트에 접속한다. 이후 명령은 모두 이 노드에서 실행한다.

```bash
ssh cka0001
```

### 1단계. cri-dockerd 설치 및 서비스 시작

```bash
sudo dpkg -i ~/cri-dockerd_0.3.9.3-0.ubuntu-jammy_amd64.deb
sudo systemctl enable --now cri-docker.service
sudo systemctl status cri-docker.service
```

`status` 화면에서는 다음 두 항목을 찾는다. 아래는 출력의 핵심 부분만 남긴 예시다.

```text
Loaded: loaded (.../cri-docker.service; enabled; ...)
Active: active (running)
```

- **`enabled`** · 부팅할 때 자동으로 시작하도록 설정됐다.
- **`active (running)`** · 지금 서비스가 실행 중이다.

상태 화면이 계속 열려 있으면 `q`를 눌러 나온다.

### 2단계. br_netfilter 확인 후 필요할 때만 로드

```bash
lsmod | grep '^br_netfilter '
```

`lsmod`는 현재 로드된 커널 모듈 목록을 보여 준다. `grep`의 `^`는 줄의 시작을 의미한다. 해설의 `grep br`보다 범위를 좁혀 첫 열의 모듈 이름이 정확히 `br_netfilter`인 줄을 찾는다.

```text
br_netfilter           36864  0
```

이 줄이 보이면 바로 3단계로 넘어간다. 뒤의 숫자는 환경마다 다를 수 있다.

**모듈 방식의 실습 환경에서 출력이 없을 때만** 다음 명령으로 로드한다.

```bash
sudo modprobe br_netfilter
```

`modprobe`는 현재 커널에 모듈을 로드한다. 직접 로드한 환경에서 재부팅 후에도 자동 로드가 필요하다면 `/etc/modules-load.d/`의 `.conf` 파일에 `br_netfilter` 한 줄을 등록한다. 최신 해설처럼 이미 준비된 환경에서는 이 추가 작업을 생략한다.

### 3단계. 시스템 매개변수 네 가지 저장 및 적용

아래 명령은 `/etc/sysctl.d/k8s.conf`를 새로 작성하는 경우다. **`tee`는 같은 이름의 파일이 있으면 내용을 덮어쓴다.** 기존 설정을 보존해야 한다면 `sudo vi /etc/sysctl.d/k8s.conf`로 열어 해당 네 항목만 추가하거나 수정한다.

```bash
cat <<EOF | sudo tee /etc/sysctl.d/k8s.conf
net.bridge.bridge-nf-call-iptables=1
net.ipv6.conf.all.forwarding=1
net.ipv4.ip_forward=1
net.netfilter.nf_conntrack_max=131072
EOF
```

저장이 끝나면 다음 명령을 실행한다.

```bash
sudo sysctl --system
```

이 명령은 시스템의 sysctl 설정 파일들을 읽어 실행 중인 커널에 반영한다. 여러 파일의 처리 내용이 함께 출력될 수 있으므로 마지막 단계에서 실제 값도 확인한다.

### 4단계. 현재 커널에 반영된 값 확인

```bash
sysctl net.bridge.bridge-nf-call-iptables
sysctl net.ipv6.conf.all.forwarding
sysctl net.ipv4.ip_forward
sysctl net.netfilter.nf_conntrack_max
```

**예상 출력**

```text
net.bridge.bridge-nf-call-iptables = 1
net.ipv6.conf.all.forwarding = 1
net.ipv4.ip_forward = 1
net.netfilter.nf_conntrack_max = 131072
```

파일에 적은 값과 실제 적용된 값이 모두 일치해야 한다. 첫 번째 키를 찾을 수 없다는 메시지가 나오면 `br_netfilter`가 로드되어 있는지 확인한다. 모듈을 뒤늦게 로드했다면 `sudo sysctl --system`을 다시 실행한다.

## Part 7. 능동적 복습

**1. Docker가 이미 설치됐는데도 `cri-dockerd`가 필요한 이유를 설명해 보자.**

> **정답 및 해설** · kubelet은 CRI로 컨테이너 실행을 요청한다. `cri-dockerd`는 이 요청을 받아 Docker Engine과 연결해 준다.

**2. `systemctl start`만 실행했다면 지문의 어느 단어가 남을까?**

> **정답 및 해설** · `Enable`이 남는다. `start`는 지금 서비스를 시작한다. 자동 시작 설정과 즉시 실행을 한 번에 처리할 때는 `enable --now`를 쓴다.

**3. `br_netfilter`가 목록에 보이면 `net.bridge.bridge-nf-call-iptables=1`도 생략할 수 있을까?**

> **정답 및 해설** · 모듈이 보이면 `modprobe`만 생략할 수 있다. 브리지 패킷에 필터링을 적용할지는 별도의 매개변수로 정하므로 지문이 지정한 값까지 설정해야 한다.

## Part 8. 실전 훈련

### 훈련 1. 영어 단서로 설치 명령 만들기

`Docker is already installed`와 `Install the Debian package ~/cri-dockerd_0.3.9.3-0.ubuntu-jammy_amd64.deb`를 읽었다. 현재 디렉터리가 어디든 실행할 수 있도록 설치 명령을 작성해 보자.

#### 정답 및 해설

```bash
sudo dpkg -i ~/cri-dockerd_0.3.9.3-0.ubuntu-jammy_amd64.deb
```

패키지는 사용자 홈 디렉터리에 준비되어 있다. `~/`를 포함해 경로를 지정하고 `-i`로 설치한다. Docker 설치부터 다시 시작할 필요는 없다.

### 훈련 2. 서비스 이름과 옵션 고르기

`Enable and start the cri-docker service.`

다음 초안에서 지문에 맞게 두 부분을 고쳐 보자.

```text
sudo systemctl enable cri-dockerd
```

#### 정답 및 해설

```bash
sudo systemctl enable --now cri-docker.service
```

`enable` 뒤에 `--now`를 추가해 지금 바로 시작한다. 서비스 이름은 지문과 공식 패키지에서 확인한 `cri-docker.service`를 쓴다. 실행 파일 이름의 마지막 `d`를 서비스 이름에 붙이지 않도록 주의한다.

### 훈련 3. 모듈이 이미 로드된 환경에서 다음 작업 정하기

`lsmod | grep br`의 결과가 다음과 같다.

```text
br_netfilter           36864  0
bridge                417792  1 br_netfilter
```

이 상태에서 `sudo modprobe br_netfilter`를 실행해야 할까? 이어서 해야 할 작업은 무엇일까?

#### 정답 및 해설

첫 줄에 `br_netfilter`가 있으므로 추가 로드가 필요 없다. `/etc/sysctl.d/k8s.conf`에 네 가지 설정을 저장하고 `sudo sysctl --system`으로 반영한다. 첫 줄 끝의 `0`은 `bridge-nf-call-iptables` 설정값을 뜻하지 않는다.

### 훈련 4. 지문을 설정 파일로 옮기기

브리지 IPv4 필터링과 IPv6·IPv4 패킷 전달을 활성화하고 연결 추적 상한을 `131072`로 설정하려고 한다. 아래 초안에서 잘못된 키 두 개와 값 하나를 고쳐 보자.

```text
net.bridge.bridge-nf-call-iptables=1
net.ipv6.conf.all.ip_forward=1
net.ipv4.forwarding=1
net.netfilter.nf_conntrack_max=1
```

#### 정답 및 해설

```text
net.bridge.bridge-nf-call-iptables=1
net.ipv6.conf.all.forwarding=1
net.ipv4.ip_forward=1
net.netfilter.nf_conntrack_max=131072
```

IPv6는 `conf.all.forwarding`, IPv4는 `ip_forward`를 사용한다. 마지막 항목은 연결 추적 항목 수의 상한이므로 `131072`를 입력한다.

### 훈련 5. 지문만 보고 풀기

> You must connection to the correct host.  
> Failure to do so may result in a zero score.

```text
[candidate@base] $ ssh cka0001
```

**TASK**

> Prepare a Linux system for Kubernetes. Docker is already installed, but you need to configure it for kubeadm.
>
> Complete these tasks to prepare the system for Kubernetes:
>
> 1. Set up cri-dockerd:
>
> - Install the Debian package `~/cri-dockerd_0.3.9.3-0.ubuntu-jammy_amd64.deb`
> - Debian packages are installed using `dpkg`.
> - Enable and start the cri-docker service.
>
> 2. Configure these system parameters:
>
> - Set `net.bridge.bridge-nf-call-iptables` to `1`
> - Set `net.ipv6.conf.all.forwarding` to `1`
> - Set `net.ipv4.ip_forward` to `1`
> - Set `net.netfilter.nf_conntrack_max` to `131072`

```text
dpkg -i cri-dockerd_0.3.9.3-0.ubuntu-jammy_amd64.deb
```

#### 정답 및 해설

**① 지정된 호스트에서 패키지를 설치하고 서비스 시작**

```bash
ssh cka0001
sudo dpkg -i ~/cri-dockerd_0.3.9.3-0.ubuntu-jammy_amd64.deb
sudo systemctl enable --now cri-docker.service
sudo systemctl status cri-docker.service
```

`enabled`와 `active (running)`을 확인한다.

**② 브리지 필터링 모듈 확인**

```bash
lsmod | grep '^br_netfilter '
```

이미 로드되어 있다면 다음 단계로 넘어간다. 모듈을 로드해야 하는 환경에서만 `sudo modprobe br_netfilter`를 실행한다.

**③ 설정 파일 작성 후 커널에 반영**

기존에 보존할 설정이 없는 실습 환경을 기준으로 한다.

```bash
cat <<EOF | sudo tee /etc/sysctl.d/k8s.conf
net.bridge.bridge-nf-call-iptables=1
net.ipv6.conf.all.forwarding=1
net.ipv4.ip_forward=1
net.netfilter.nf_conntrack_max=131072
EOF
sudo sysctl --system
```

**④ 네 가지 설정값 확인**

```bash
sysctl net.bridge.bridge-nf-call-iptables
sysctl net.ipv6.conf.all.forwarding
sysctl net.ipv4.ip_forward
sysctl net.netfilter.nf_conntrack_max
```

위 순서대로 `1`, `1`, `1`, `131072`가 표시되는지 확인한다.

## Part 9. 최종 복습

> #### 지문을 읽고 떠올릴 세 가지
>
> - **`Debian package`** · 홈 디렉터리에 있는 `.deb` 파일을 `sudo dpkg -i`로 설치한다.
> - **`Enable and start`** · `sudo systemctl enable --now cri-docker.service`로 자동 시작과 즉시 실행을 처리한다.
> - **`system parameters`** · `br_netfilter`를 확인한 뒤 네 가지 설정을 저장하고 `sudo sysctl --system`을 실행한다.

- [ ] 지정된 `cka0001` 호스트에서 작업했다.
- [ ] 지문에 주어진 `cri-dockerd` 패키지를 설치했다.
- [ ] `cri-docker.service`가 자동 시작으로 설정되어 있고 현재 실행 중이다.
- [ ] `br_netfilter`가 로드되어 있는지 확인했다.
- [ ] `/etc/sysctl.d/k8s.conf`에 네 가지 매개변수를 저장했다.
- [ ] 실제 커널에서 조회한 값이 지문과 일치한다.

**한 문장 복습** · Docker와 kubelet을 연결할 서비스를 시작하고, 브리지 모듈이 준비된 상태에서 네 가지 커널 설정을 저장한 뒤 바로 적용한다.
