---
title: "[CKA] CNI"
description: "NetworkPolicy 집행 조건을 기준으로 Calico를 선택하고 버전별 설치 절차를 살펴봅니다."
pubDate: "2027-01-02"
slug: "cka-cni"
topic: "cloud-native/kubernetes/cka"
category: "CKA"
tags: []
draft: false
---

# CKA 실전 6-2 | NetworkPolicy를 지원하는 CNI로 Calico 설치하기

Flannel과 Calico 중 하나를 골라 파드끼리 통신할 수 있게 만들라는 문제다. 둘 다 파드 네트워크를 구성할 수 있다면, 무엇을 보고 하나를 고를까?

결정적인 단어는 **`enforcement`**다. 이 문제는 NetworkPolicy에 적힌 규칙대로 실제 통신을 허용하거나 차단할 수 있어야 한다. 지문에 제시된 두 가지 설치 방식 중 이 조건을 만족하는 **Calico**를 선택한다.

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

**Quick Reference** · [CNI](https://kubernetes.io/docs/concepts/extend-kubernetes/compute-storage-net/network-plugins/) · [Flannel](https://github.com/flannel-io/flannel) · [Calico](https://docs.tigera.io/calico/3.30/getting-started/kubernetes/self-managed-onprem/onpremises)

> You must connection to the correct host.  
> Failure to do so may result in a zero score.

```text
[candidate@base] $ ssh cka0001
```

**TASK**

> Install and configure a Container Network Interface (CNI) of your choice that meets the specified requirements. Choose one of the following CNI options:
>
> **Flannel** using the manifest:  
> (`https://github.com/flannel-io/flannel/releases/download/v0.26.1/kube-flannel.yml`)
>
> **Calico** using the manifest:  
> (`https://raw.githubusercontent.com/projectcalico/calico/v3.29.2/manifests/tigera-operator.yaml`)
>
> Ensure the selected CNI is properly installed and configured in the Kubernetes cluster.
>
> The CNI you choose must:
>
> - Let Pods communicate with each other
> - **Support Network Policy enforcement**
> - **Install from manifest files (do not use Helm)**

### 지문의 조건을 작업으로 바꾸기

| 지문에서 찾을 표현 | 실제로 할 일 |
| --- | --- |
| `Choose one` | 제시된 CNI 중 하나만 설치한다. |
| `Let Pods communicate` | 파드 간 통신이 가능한 네트워크를 구성한다. |
| `Support Network Policy enforcement` | 실제 트래픽에 정책을 적용할 수 있는 Calico를 고른다. |
| `Install from manifest files` | 지문의 YAML 주소를 `kubectl create -f`에 전달한다. |
| `do not use Helm` | Helm 저장소 등록과 `helm install`은 생략한다. |
| `properly installed and configured` | Calico의 네트워크 구성 요소까지 준비됐는지 확인한다. |

지문은 **NetworkPolicy를 적용할 수 있는 환경**을 요구한다. 허용할 출발지나 포트 등 정책 규칙은 주어지지 않았다. 별도의 NetworkPolicy를 만들 필요가 없다.

> #### 원문과 해설의 버전 구분
>
> - **문제 PDF** · Calico `v3.29.2`를 지정한다. 원문을 그대로 풀 때는 이 버전을 쓴다.
> - **제공된 해설** · `v3.31.1`의 `tigera-operator.yaml`을 사용한다. 실전 풀이에서 이 버전을 먼저 살펴본다.
> - **시험에서의 기준** · 화면에 주어진 버전과 URL을 우선한다. 두 버전의 설치 명령을 한 클러스터에서 이어서 실행하지 않는다.

## Part 2. 핵심 개념

### CNI는 파드가 통신할 때 어떤 역할을 할까?

**CNI(Container Network Interface)**는 컨테이너 런타임과 네트워크 플러그인이 파드의 네트워크를 설정할 때 사용하는 표준 인터페이스다. 실습에서 흔히 말하는 ‘CNI 설치’는 이 규격에 맞는 네트워크 플러그인을 클러스터에 설치한다는 뜻이다.

**NetworkPolicy**는 어떤 파드 사이에서 어떤 통신을 허용할지 정하는 Kubernetes 리소스다. 네트워크 플러그인이 이 규칙을 실제 트래픽에 적용해야 효과가 생긴다.

예를 들어 `backend`로 들어오는 트래픽을 `frontend`에서만 허용하는 정책이 있다고 하자. 다른 허용 정책이 없다면 다음처럼 동작한다.

```mermaid
flowchart LR
    accTitle: 정책이 적용되면 frontend의 요청은 허용되고 다른 파드의 요청은 차단되는 예
    F["frontend"]:::op -->|허용| B["backend"]:::ok
    X["다른 파드"]:::base -. 차단 .-> B
    classDef op fill:#e0edff,stroke:#3674ce,color:#103e82,stroke-width:1.5px
    classDef ok fill:#dcf8ee,stroke:#149174,color:#075b49,stroke-width:1.5px
    classDef base fill:#ffe7e9,stroke:#d55367,color:#902137,stroke-width:1.5px
```

위 그림에서 `frontend`가 `backend`에 도달하는 것은 파드 간 통신의 예다. 출발지에 따라 요청을 구분해 차단하는 것이 **정책 집행(enforcement)**이다.

### Flannel과 Calico 중 왜 Calico일까?

| 지문에서 제시한 방식 | 파드 간 통신 | NetworkPolicy 집행 |
| --- | --- | --- |
| Flannel `v0.26.1` 단독 설치 | 가능 | 별도 정책 구성 요소 필요 |
| Calico 네트워크 설치 | 가능 | 지원 |

[Flannel v0.26.1의 공식 설명](https://github.com/flannel-io/flannel/blob/v0.26.1/README.md)도 네트워크 정책에는 Calico 같은 별도 프로젝트를 사용할 수 있다고 안내한다. 지문은 하나만 선택하라고 했으므로 두 조건을 함께 만족하는 Calico가 적합하다.

### tigera-operator.yaml을 만들면 무엇이 설치될까?

**Tigera Operator**는 Kubernetes 안에서 Calico의 설치와 구성을 관리하는 컨트롤러다. Operator는 `Installation`이라는 설정을 읽고 그 내용에 맞춰 네트워크 구성 요소를 배포한다.

| 이름 | 쉬운 설명 | 이번 문제에서의 역할 |
| --- | --- | --- |
| CRD | Kubernetes에 새로운 리소스 종류를 등록하는 정의 | `Installation` 같은 종류를 사용할 수 있게 한다. |
| Tigera Operator | 설정을 읽고 필요한 작업을 수행하는 프로그램 | Calico 구성 요소를 배포하고 관리한다. |
| `Installation/default` | 클러스터에 생성된 실제 설치 설정 | 사용할 파드 IP 범위 등 원하는 구성을 지정한다. |

**리소스 종류가 등록된 것과 실제 설정이 생성된 것은 다르다.** 예를 들어 Kubernetes가 `Installation`이라는 종류를 알아도 이름이 `default`인 설치 설정이 아직 없을 수 있다.

## Part 3. 명령어와 YAML 읽기

### 제공된 해설의 한 줄 해석하기

```bash
kubectl create -f https://raw.githubusercontent.com/projectcalico/calico/v3.31.1/manifests/tigera-operator.yaml
```

| 구성 요소 | 의미 |
| --- | --- |
| `kubectl` | 현재 연결된 Kubernetes 클러스터에 요청한다. |
| `create` | 매니페스트에 정의된 리소스를 새로 만든다. |
| `-f` | 읽어 올 YAML 파일의 경로나 URL을 지정한다. |
| `v3.31.1` | 제공된 해설에서 사용한 Calico 버전이다. |
| `tigera-operator.yaml` | Operator가 동작할 네임스페이스, 권한, Deployment 등을 정의한 파일이다. |

**매니페스트(manifest)**는 만들 리소스의 종류와 설정을 적은 파일이다. `-f` 뒤에 URL을 넣으면 `kubectl`이 해당 파일을 읽어 리소스를 생성한다. 이미 생성한 리소스에 `create`를 반복하면 `AlreadyExists`가 나올 수 있다.

### 이름이 비슷한 설치 파일 세 개

`v3.31.1`의 공식 설치 예시에서 각 파일이 맡는 역할을 보자.

| 매니페스트 | 확인할 내용 |
| --- | --- |
| [operator-crds.yaml](https://raw.githubusercontent.com/projectcalico/calico/v3.31.1/manifests/operator-crds.yaml) | `Installation` 등 Calico와 Operator가 쓸 리소스 종류를 등록한다. |
| [tigera-operator.yaml](https://raw.githubusercontent.com/projectcalico/calico/v3.31.1/manifests/tigera-operator.yaml) | 설치를 담당하는 `tigera-operator`를 배포한다. |
| [custom-resources.yaml](https://raw.githubusercontent.com/projectcalico/calico/v3.31.1/manifests/custom-resources.yaml) | `Installation` 등 실제 설정을 생성한다. |

마지막 파일에서 이번 문제에 필요한 부분만 발췌하면 다음과 같다.

```yaml
apiVersion: operator.tigera.io/v1
kind: Installation
metadata:
  name: default
spec:
  calicoNetwork:
    ipPools:
      - name: default-ipv4-ippool
        blockSize: 26
        cidr: 192.168.0.0/16
```

`cidr`은 여기서 Calico가 파드에 IP를 할당할 주소 범위다. `192.168.0.0/16`은 공식 예시 파일에 들어 있는 값이다. 지문이 클러스터의 실제 파드 주소 범위를 따로 지정했다면 그 범위에 맞춘다. 위 발췌본은 필드 위치를 읽는 용도다.

## Part 4. 문제 해결 전략

### 해설의 한 줄로 충분한지 어떻게 판단할까?

해설의 명령은 **Operator를 배포하는 단계**다. 실습 환경에 이미 필요한 리소스가 준비돼 있다면 직접 입력할 명령은 짧아진다. 반대로 아무 설정도 없는 클러스터에서는 설치를 요청할 리소스까지 필요하다.

```mermaid
flowchart TD
    accTitle: 버전에 맞게 Operator와 CRD를 준비한 뒤 기존 Installation 유무에 따라 진행하는 순서
    V["지문의 버전 확인"]:::base --> A["CRD와 Operator 준비"]:::op
    A --> B{"Installation
default가 있나?"}:::check
    B -->|있음| C["기존 설정 유지"]:::ok
    B -->|없음| D["파드 IP 범위 확인
설치 설정 생성"]:::cfg
    C --> E["Calico 동작 확인"]:::ok
    D --> E
    classDef base fill:#edf2f8,stroke:#718399,color:#24374e,stroke-width:1.5px
    classDef op fill:#e0edff,stroke:#3674ce,color:#103e82,stroke-width:1.5px
    classDef cfg fill:#eee9ff,stroke:#8761d6,color:#4a2686,stroke-width:1.5px
    classDef check fill:#fff1cc,stroke:#cc8118,color:#82410c,stroke-width:1.5px
    classDef ok fill:#dcf8ee,stroke:#149174,color:#075b49,stroke-width:1.5px
```

CRD 등록 여부가 불분명하면 `kubectl get crd installations.operator.tigera.io`로 `Installation` 정의가 있는지 확인한다. Operator와 CRD가 준비되면 다음 명령으로 실제 설치 설정을 조회한다.

```bash
kubectl get installation.operator.tigera.io default
```

| 조회 결과 | 해석과 다음 행동 |
| --- | --- |
| 이름이 `default`인 항목이 보임 | 설정이 이미 있다. 중복 생성하지 않고 설치 상태를 확인한다. |
| `installations.operator.tigera.io "default" not found` | 리소스 종류는 등록됐고 실제 설정이 없다. 실습에서 제공한 설정이나 같은 버전의 설치 예시를 확인한다. |
| `the server doesn't have a resource type ...` | 아직 리소스 종류를 인식하지 못한다. CRD 등록이 끝났는지 먼저 확인한다. |

마지막 두 결과의 차이는 **어떤 이름을 모른다는 것인지**에 있다. `default`를 찾을 수 없는 경우와 `Installation` 자체를 모르는 경우를 구별하자.

## Part 5. 공식 문서 탐색

### 시험에서 먼저 열 문서

| 막힌 부분 | 문서에서 찾을 영어 |
| --- | --- |
| 네트워크 플러그인이 하는 일 | [Kubernetes Network Plugins](https://kubernetes.io/docs/concepts/extend-kubernetes/compute-storage-net/network-plugins/)에서 `CNI`를 찾는다. |
| 정책 집행 조건 | [Kubernetes Network Policies](https://kubernetes.io/docs/concepts/services-networking/network-policies/)에서 `enforcement`를 찾는다. |
| Calico 설치 파일과 순서 | 지문의 Calico Quick Reference에서 `tigera-operator.yaml`과 `custom-resources.yaml`을 찾는다. |
| Operator 설치 후 상태 확인 | [Calico 설치 안내](https://docs.tigera.io/calico/latest/getting-started/kubernetes/self-managed-onprem/onpremises)에서 `tigerastatus`를 찾는다. |

**문서 적용 연습** · PDF의 Calico 링크에는 `v3.29.2`가 있고, Quick Reference에는 `3.30` 문서가 연결되어 있다. 제공된 해설은 `v3.31.1`이다. PDF 지문 그대로 푼다면 어떤 URL을 복사할까?

> **정답 및 해설** · PDF 본문이 지정한 `v3.29.2/manifests/tigera-operator.yaml` 주소를 사용한다. 문서에서 설치 절차를 찾아보되, 다른 버전의 파일을 섞지 않는다.

### 버전별 차이를 복습할 때

- **PDF의 `v3.29.2`** · [Operator 매니페스트](https://raw.githubusercontent.com/projectcalico/calico/v3.29.2/manifests/tigera-operator.yaml) 안에서 `installations.operator.tigera.io`를 검색하면 CRD 정의가 함께 들어 있다. [설치 설정](https://raw.githubusercontent.com/projectcalico/calico/v3.29.2/manifests/custom-resources.yaml)은 별도 파일에 있다.
- **해설의 `v3.31.1`** · [Tigera의 해당 버전 설치 예시](https://docs.tigera.io/calico-cloud/networking/ingress-gateway/tutorial-ingress-gateway-canary)에서는 `operator-crds.yaml`, `tigera-operator.yaml`, `custom-resources.yaml` 순서로 생성한다. 페이지에서 `v3.31.1/manifests`를 검색하면 된다.

시험 중에는 허용된 Kubernetes 문서와 문제에 제공된 Quick Reference를 사용한다. 위의 버전별 원본 링크는 복습할 때 비교할 자료다. [Linux Foundation 허용 자료](https://docs.linuxfoundation.org/tc-docs/certification/certification-resources-allowed)

2026년 12월 31일 확인 기준으로 [CKA 시험 환경](https://docs.linuxfoundation.org/tc-docs/certification/faq-cka-ckad-cks)은 Kubernetes v1.37, [Kubernetes 최신 릴리스](https://kubernetes.io/releases/)는 v1.38.0이다. 이 문제는 [CKA 커리큘럼](https://github.com/cncf/curriculum/blob/main/cka/README.md)의 CNI 이해와 파드 간 네트워크 구성에 해당한다.

## Part 6. 실전 풀이

```bash
ssh cka0001
```

지정된 호스트에 접속한다. 아래 **1단계에서 A와 B 중 지문에 맞는 한 가지 경로만 선택**한다. 2단계에서도 같은 버전을 유지한다.

### 1단계. 지문의 버전에 맞춰 Operator 준비

**A. 제공된 해설의 v3.31.1**

**CRD가 이미 준비된 실습 환경**에서는 아래 ②부터 실행한다. 아무것도 설치되지 않은 새 환경에서는 ①부터 시작한다.

**① 새 환경에서만 CRD 등록**

```bash
kubectl create -f https://raw.githubusercontent.com/projectcalico/calico/v3.31.1/manifests/operator-crds.yaml
```

**② 제공된 해설대로 Operator 생성**

```bash
kubectl create -f https://raw.githubusercontent.com/projectcalico/calico/v3.31.1/manifests/tigera-operator.yaml
```

**B. 문제 PDF의 v3.29.2**

PDF를 그대로 풀 때는 아래 명령으로 시작한다. 이 버전의 파일에는 Operator와 필요한 CRD 정의가 함께 들어 있다.

```bash
kubectl create -f https://raw.githubusercontent.com/projectcalico/calico/v3.29.2/manifests/tigera-operator.yaml
```

### 2단계. 기존 설치 설정을 확인하고 없을 때만 생성

```bash
kubectl get installation.operator.tigera.io default
```

`default`가 이미 있으면 3단계로 넘어간다. `Installation` 종류는 인식하지만 `default`가 없다면 실습에서 별도 설정 파일을 제공했는지 먼저 확인한다.

**별도 설정이 없고 공식 예시의 파드 IP 범위가 환경에 맞는 경우**에는 아래에서 사용 중인 버전의 명령 한 줄만 선택한다.

**A. 해설의 v3.31.1**

```bash
kubectl create -f https://raw.githubusercontent.com/projectcalico/calico/v3.31.1/manifests/custom-resources.yaml
```

**B. PDF의 v3.29.2**

```bash
kubectl create -f https://raw.githubusercontent.com/projectcalico/calico/v3.29.2/manifests/custom-resources.yaml
```

> #### 파드 IP 범위가 다르다면
>
> kubeadm으로 구성한 클러스터에서는 `kubectl get cm kubeadm-config -n kube-system -o yaml`의 `podSubnet`을 참고할 수 있다. 지문이나 클러스터가 다른 파드 대역을 지정했다면 위 URL을 바로 적용하지 않는다. 해당 버전의 `custom-resources.yaml`을 내려받아 `spec.calicoNetwork.ipPools`의 `cidr`을 맞춘 뒤 `kubectl create -f custom-resources.yaml`로 적용한다.

### 3단계. Calico 네트워크 구성 요소 확인

```bash
kubectl get tigerastatus
kubectl get pods -n calico-system
```

| 확인 대상 | 읽어야 할 내용 |
| --- | --- |
| `kubectl get tigerastatus` | `calico` 행에서 `AVAILABLE`이 `True`이고 `DEGRADED`가 `False`인지 확인한다. |
| `kubectl get pods -n calico-system` | `calico-node` 등 네트워크 파드가 `Running`이고 `READY`가 모두 채워졌는지 본다. |

설치 직후에는 Operator가 리소스를 만드는 데 시간이 걸린다. `tigera-operator` 파드 하나가 실행 중이더라도 Calico 네트워크가 아직 준비 중일 수 있다.

위 명령은 설치 상태를 확인하는 용도다. 실제 통신을 점검할 테스트 파드와 대상이 제공됐다면 허용된 경로로 통신되는지도 확인한다. 원문에는 별도의 테스트 주소나 새로 작성할 정책 규칙이 없다.

## Part 7. 능동적 복습

**1. `Let Pods communicate with each other`만 읽고도 Calico로 결정할 수 있을까?**

> **정답 및 해설** · 두 후보 모두 파드 간 통신을 제공한다. `Support Network Policy enforcement`까지 읽어야 지문의 Flannel 단독 구성과 Calico를 구별할 수 있다.

**2. NetworkPolicy를 생성할 수 있으면 트래픽도 규칙에 따라 차단될까?**

> **정답 및 해설** · Kubernetes API가 정책을 받아들인 뒤 네트워크 플러그인이 그 규칙을 집행해야 차단된다. 그래서 지문은 `enforcement`를 강조한다.

**3. `tigera-operator.yaml`과 `custom-resources.yaml`의 역할을 한 문장으로 설명해 보자.**

> **정답 및 해설** · 앞의 파일은 Calico 설치를 관리하는 Operator를 배포하고, 뒤의 파일은 Operator가 읽을 `Installation` 같은 설정을 만든다.

## Part 8. 실전 훈련

### 훈련 1. 선택을 결정하는 영어 단서 찾기

다음 세 조건 중 제시된 Flannel 단독 설치를 제외하게 만드는 조건은 무엇일까?

1. `Let Pods communicate with each other`
2. `Support Network Policy enforcement`
3. `Install from manifest files`

#### 정답 및 해설

**2번**이다. 두 후보 모두 매니페스트로 설치할 수 있고 파드 간 통신을 지원한다. 제시된 Flannel 구성에서 정책까지 집행하려면 추가 구성 요소가 필요하다. 따라서 Calico를 선택한다.

### 훈련 2. URL을 보고 명령어 조합하기

지문에 `do not use Helm`과 다음 URL이 있다. 이번 연습에서는 CRD가 미리 등록되어 있다. Operator를 생성하는 명령을 작성해 보자.

```text
https://raw.githubusercontent.com/projectcalico/calico/v3.31.1/manifests/tigera-operator.yaml
```

#### 정답 및 해설

```bash
kubectl create -f https://raw.githubusercontent.com/projectcalico/calico/v3.31.1/manifests/tigera-operator.yaml
```

파일 주소 앞에 `kubectl create -f`를 붙인다. 주소에 버전과 파일 이름이 이미 들어 있으므로 Helm의 `--version` 같은 옵션은 필요 없다.

### 훈련 3. 버전이 섞인 풀이 고치기

PDF가 지정한 `v3.29.2`로 Operator를 만들었다. 설치 설정이 없어서 아래 두 파일 중 하나를 사용하려고 한다. 두 파일 모두 파드 주소 범위가 실습 환경과 맞는다고 가정한다.

- **A** · `v3.31.1/manifests/custom-resources.yaml`
- **B** · `v3.29.2/manifests/custom-resources.yaml`

#### 정답 및 해설

**B**를 사용한다. 지문에서 선택한 버전과 일치한다. 다른 버전의 파일은 이전 Operator가 인식하지 못하는 리소스를 포함할 수 있다.

### 훈련 4. 환경에 이미 있는 설정 구별하기

두 클러스터 모두 Operator가 실행 중이다. A에서는 `Installation/default`가 이미 보인다. B에서는 `Installation` 종류가 등록되어 있지만 `default`를 찾을 수 없다. 어느 쪽에 설치 설정을 추가해야 할까?

#### 정답 및 해설

**B에만 설치 설정이 필요하다.** A는 기존 설정을 유지한 채 설치가 진행되는지 본다. B는 지문과 파드 IP 범위에 맞는 설치 설정을 생성해야 Operator가 그 설정에 따라 Calico를 배포할 수 있다.

### 훈련 5. 지문만 보고 풀기

> You must connection to the correct host.  
> Failure to do so may result in a zero score.

```text
[candidate@base] $ ssh cka0001
```

**TASK**

> Install and configure a Container Network Interface (CNI) of your choice that meets the specified requirements. Choose one of the following CNI options:
>
> Flannel using the manifest:  
> (`https://github.com/flannel-io/flannel/releases/download/v0.26.1/kube-flannel.yml`)
>
> Calico using the manifest:  
> (`https://raw.githubusercontent.com/projectcalico/calico/v3.29.2/manifests/tigera-operator.yaml`)
>
> Ensure the selected CNI is properly installed and configured in the Kubernetes cluster.
>
> The CNI you choose must:
>
> - Let Pods communicate with each other
> - Support Network Policy enforcement
> - Install from manifest files (do not use Helm)

#### 정답 및 해설

**① 정책 집행 조건을 읽고 Calico 선택**

지문은 파드 간 통신과 NetworkPolicy 집행을 모두 요구한다. 설치 방법은 매니페스트로 제한한다. 이 훈련은 위 PDF 원문에 맞춰 `v3.29.2`를 사용한다.

**② 지정된 호스트에서 원문의 매니페스트로 Operator 생성**

```bash
ssh cka0001
kubectl create -f https://raw.githubusercontent.com/projectcalico/calico/v3.29.2/manifests/tigera-operator.yaml
```

**③ 설치 설정이 없는 경우에만 추가**

```bash
kubectl get installation.operator.tigera.io default
```

`Installation/default`가 있으면 다음 생성 명령을 건너뛴다. 없고 별도 지정 파일도 없으며 공식 예시의 파드 IP 범위가 맞는 경우 아래 명령을 사용한다.

```bash
kubectl create -f https://raw.githubusercontent.com/projectcalico/calico/v3.29.2/manifests/custom-resources.yaml
```

**④ 네트워크 구성 요소 확인**

```bash
kubectl get tigerastatus
kubectl get pods -n calico-system
```

`calico`의 가용 상태와 네트워크 파드의 준비 상태를 확인한다. Flannel을 추가로 설치하거나 별도의 NetworkPolicy를 만들 필요는 없다.

## Part 9. 최종 복습

> #### 지문에서 떠올릴 세 가지
>
> - **`Network Policy enforcement`** · 통신 규칙을 집행할 수 있는 Calico를 고른다.
> - **`manifest files`** · 지문에 주어진 버전의 URL을 `kubectl create -f`에 넣는다.
> - **`installed and configured`** · Operator와 설치 설정이 준비된 뒤 Calico 네트워크가 동작하는지 확인한다.

- [ ] 문제에 지정된 호스트에 접속했다.
- [ ] 두 후보 중 Calico 하나를 선택했고 Helm을 사용하지 않았다.
- [ ] 지문에 지정된 버전의 매니페스트를 사용했다.
- [ ] 기존 설치 설정의 유무를 확인하고 필요한 경우에만 생성했다.
- [ ] Calico의 가용 상태와 네트워크 파드의 준비 상태를 확인했다.

**한 문장 복습** · `enforcement`를 보고 Calico를 선택하고, 지문이 지정한 매니페스트로 Operator와 설치 설정을 준비한 뒤 네트워크 상태를 확인한다.
