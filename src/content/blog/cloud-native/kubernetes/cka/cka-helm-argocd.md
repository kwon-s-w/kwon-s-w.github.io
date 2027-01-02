---
title: "[CKA] Helm Argo CD"
description: "기존 CRD를 유지하면서 Helm으로 Argo CD 차트의 YAML을 저장하고 같은 설정으로 설치합니다."
pubDate: "2027-01-02"
slug: "cka-helm-argocd"
topic: "cloud-native/kubernetes/cka"
category: "CKA"
tags: []
draft: false
---

# CKA 실전 6-2 | 기존 CRD를 유지하며 Helm으로 Argo CD 설치하기

Argo CD를 설치하는 명령에는 `argocd`가 두 번 나온다.

```bash
helm install argocd argo/argo-cd -n argocd --version 8.6.4 --set crds.install=false
```

앞의 `argocd`는 **Helm으로 설치한 앱을 구별할 이름**이고, `-n` 뒤의 `argocd`는 **설치할 네임스페이스**다. 이 둘을 구별하면 YAML을 생성할 때 어느 쪽을 생략할 수 있는지도 보인다.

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

**Quick Reference** · [ArgoCD](https://argo-cd.readthedocs.io/en/stable/getting_started/) · [ArgoCD(Artifacthub)](https://artifacthub.io/packages/helm/argo/argo-cd) · [Helm](https://helm.sh/docs/helm/)

> You must connection to the correct host.  
> Failure to do so may result in a zero score.

```text
[candidate@base] $ ssh cka0001
```

**TASK**

> Install Argo CD in the cluster:
>
> Add the official Argo CD Helm repository with the name **argo**.  
> * Repository Path: `https://argoproj.github.io/argo-helm/`
>
> The Argo CD CRDs have already been pre-installed in the cluster.
>
> Generate a helm template of the Argo CD **Helm chart version 8.6.4** for the **argocd** namespace and save it to **`~/argo-helm.yaml`**.
>
> Configure the chart to **not install CRDs**.
>
> **Install** Argo CD using Helm with **release name argocd** using the same version and configuration as used in the template **8.6.4**.
>
> Install it in the **argocd** namespace and configure it to **not install CRDs**.
>
> You do not need to configure access to the Argo CD server UI.

### 지문에서 먼저 찾을 세 동사

| 동사 | 실제 작업 | 결과 |
| --- | --- | --- |
| `Add` | 공식 차트 저장소를 `argo`라는 이름으로 등록한다. | 로컬 Helm에서 `argo` 저장소를 검색할 수 있다. |
| `Generate` | 차트 설정을 반영한 Kubernetes YAML을 생성한다. | 지정한 호스트의 `~/argo-helm.yaml`에 저장된다. |
| `Install` | 같은 차트 버전과 설정으로 클러스터에 설치한다. | `argocd` 네임스페이스에 `argocd` 릴리스가 생긴다. |

이 문제에는 **파일을 남기는 작업과 클러스터에 설치하는 작업**이 모두 있다. YAML만 저장하고 끝내면 설치 요구사항이 남고, 설치만 하면 제출할 파일이 없다.

> #### 다음 표현을 읽으면 명령어가 정해진다
>
> - **`Helm chart version 8.6.4`** · 차트 버전을 `--version 8.6.4`로 고정한다.
> - **`CRDs have already been pre-installed`** · 기존 CRD를 사용하도록 두 명령 모두에 `--set crds.install=false`를 넣는다.
> - **`same version and configuration`** · 차트, 네임스페이스, 버전, CRD 설정을 두 명령에서 동일하게 유지한다.
> - **`release name argocd`** · 설치 명령의 `install` 바로 뒤에 `argocd`를 적는다.
> - **`do not need to configure access`** · Argo CD 웹 화면 접속 설정은 생략한다.

## Part 2. 핵심 개념

### Helm으로 무엇을 설치할까?

**Helm**은 Kubernetes에 애플리케이션을 설치하고 관리하는 도구다. **Argo CD**는 Git에 정의한 배포 상태를 Kubernetes 클러스터에 반영하는 도구다. 이번에는 Helm을 사용해 Argo CD 자체를 설치한다.

처음 보면 `argo`, `argo-cd`, `argocd`가 모두 같은 이름처럼 보인다. 역할별로 나눠 보자.

| 용어 | 뜻 | 이 문제의 값 |
| --- | --- | --- |
| 저장소(Repository) | 여러 차트를 제공하는 곳 | 등록 이름 `argo` |
| 차트(Chart) | 설치할 리소스의 템플릿과 기본 설정을 담은 패키지 | `argo-cd` |
| 릴리스(Release) | 차트를 이용해 설치한 하나의 배포 단위 | `argocd` |
| 네임스페이스(Namespace) | 릴리스를 설치할 클러스터 안의 작업 공간 | `argocd` |

```mermaid
flowchart LR
    accTitle: argo 저장소 안의 여러 차트 중 Argo CD 설치에 사용할 차트 선택
    R["저장소
argo"]:::cfg --> A["argo/argo-cd
Argo CD"]:::ok
    R --> B["argo/argo
Workflows"]:::base
    R --> C["argo/argo-rollouts
Rollouts"]:::base
    classDef cfg fill:#eee9ff,stroke:#8761d6,color:#4a2686,stroke-width:1.5px
    classDef ok fill:#dcf8ee,stroke:#149174,color:#075b49,stroke-width:1.5px
    classDef base fill:#edf2f8,stroke:#718399,color:#24374e,stroke-width:1.5px
```

Helm에서는 `저장소 이름/차트 이름` 형식으로 차트를 지정한다. 이 문제에서 `argo/argo-cd`는 **`argo`로 등록한 저장소에서 `argo-cd` 차트를 찾으라**는 뜻이다.

### helm template과 helm install의 차이

차트에는 설치할 리소스의 틀과 기본값이 들어 있다. 여기에 사용자가 지정한 설정을 반영해 실제 Kubernetes YAML을 만드는 과정을 **렌더링**이라고 한다.

```mermaid
flowchart TD
    accTitle: 같은 Argo CD 차트 설정으로 파일 생성과 Helm 설치를 각각 수행하는 과정
    A["argo/argo-cd · 8.6.4
네임스페이스 argocd
crds.install=false"]:::cfg --> T["helm template"]:::op
    A --> I["helm install"]:::op
    T --> F["호스트에 파일 저장
~/argo-helm.yaml"]:::ok
    I --> R["클러스터에 설치
릴리스 argocd"]:::ok
    classDef cfg fill:#eee9ff,stroke:#8761d6,color:#4a2686,stroke-width:1.5px
    classDef op fill:#e0edff,stroke:#3674ce,color:#103e82,stroke-width:1.5px
    classDef ok fill:#dcf8ee,stroke:#149174,color:#075b49,stroke-width:1.5px
```

왼쪽에서 `helm template`은 YAML을 출력하고, 셸의 `>`가 그 출력을 파일에 저장한다. 이 시점에는 아직 클러스터에 Argo CD가 설치되지 않았다.

오른쪽에서는 `helm install`에 같은 차트와 설정을 전달한다. **저장한 `~/argo-helm.yaml`을 `kubectl apply`로 다시 적용할 필요가 없다.** 지문은 Helm이 `argocd`라는 릴리스를 만들도록 요구한다.

### CRD가 이미 있다면 어떤 설정을 바꿀까?

**CRD(CustomResourceDefinition)**는 Kubernetes가 새로운 종류의 리소스를 인식할 수 있도록 정의하는 객체다. 예를 들어 Argo CD가 사용하는 `Application`을 클러스터에 등록할 때 쓰인다.

문제에서는 Argo CD의 CRD가 이미 설치되어 있다. 그런데 [Argo CD 차트 8.6.4의 기본 설정](https://raw.githubusercontent.com/argoproj/argo-helm/argo-cd-8.6.4/charts/argo-cd/values.yaml)을 보면 다음과 같다.

```yaml
crds:
  install: true
```

Helm의 `--set`을 사용하면 이번 실행에서 원하는 설정값을 덮어쓸 수 있다. YAML에서 위아래로 중첩된 두 키를 점으로 연결한다.

| 차트 설정 | 명령에 넣을 내용 |
| --- | --- |
| 상위 키 `crds`와 하위 키 `install` | `crds.install` |
| 새로 설치하지 않도록 변경 | `false` |
| **완성된 옵션** | **`--set crds.install=false`** |

기존 CRD는 클러스터에 그대로 남는다. 이 옵션은 **이번 차트가 CRD를 설치하는 부분**만 끈다.

## Part 3. 명령어와 YAML 읽기

### 저장소 등록과 차트 검색

```bash
helm repo add argo https://argoproj.github.io/argo-helm/
helm repo list
helm search repo argo
```

| 명령 | 무엇을 알아낼까? |
| --- | --- |
| `helm repo add argo URL` | 해당 URL을 로컬 Helm에서 `argo`라는 이름으로 사용할 수 있게 등록한다. |
| `helm repo list` | 등록한 저장소의 이름과 URL을 확인한다. |
| `helm search repo argo` | 등록된 저장소에서 `argo`를 검색하고 사용할 차트의 정확한 이름을 찾는다. |

`helm search repo argo`에서 같은 차트의 최신 버전만 보일 수 있다. 지정한 버전이 있는지 찾고 싶다면 다음처럼 범위를 좁힌다.

```bash
helm search repo argo/argo-cd --version 8.6.4
```

[해당 차트의 Chart.yaml](https://raw.githubusercontent.com/argoproj/argo-helm/argo-cd-8.6.4/charts/argo-cd/Chart.yaml)에서 두 버전을 확인할 수 있다.

| 검색 결과 열 | 의미 | 값 |
| --- | --- | --- |
| `CHART VERSION` | Helm 패키지 버전 | **`8.6.4`** |
| `APP VERSION` | 패키지에 표시된 Argo CD 앱 버전 | `v3.1.8` |

지문은 `Helm chart version`을 지정했다. 따라서 두 명령의 `--version` 뒤에는 `8.6.4`를 쓴다.

### 템플릿 생성과 설치 명령 비교

```bash
helm template argo/argo-cd -n argocd --version 8.6.4 --set crds.install=false > ~/argo-helm.yaml
helm install argocd argo/argo-cd -n argocd --version 8.6.4 --set crds.install=false
```

| 구성 요소 | `helm template` | `helm install` |
| --- | --- | --- |
| 릴리스 이름 | 지문에 지정이 없어 생략 | `argocd` |
| 차트 | `argo/argo-cd` | `argo/argo-cd` |
| 네임스페이스 | `-n argocd` | `-n argocd` |
| 차트 버전 | `--version 8.6.4` | `--version 8.6.4` |
| CRD 설정 | `--set crds.install=false` | `--set crds.install=false` |
| 파일 저장 | `> ~/argo-helm.yaml` | 생략 |

`-n`은 `--namespace`의 약어다. `~`는 현재 사용자의 홈 디렉터리를 가리킨다. `>`는 명령의 표준 출력을 지정한 파일에 쓰며, 같은 이름의 파일이 있으면 내용을 덮어쓴다.

### 업데이트를 적용하면 무엇이 달라질까?

> #### 2026년 5월 15일 · 템플릿의 릴리스 이름
>
> `helm template`은 이름을 생략하면 [기본 이름 `release-name`](https://github.com/helm/helm/blob/v3.19.0/cmd/helm/template.go#L83)으로 렌더링한다. 이 지문은 설치 단계에서만 `release name argocd`를 요구한다. 그래서 템플릿은 `helm template argo/argo-cd`로 시작한다.

기본 이름과 실제 설치 이름이 다르므로 릴리스 이름을 참조하는 리소스는 저장된 YAML과 실제 설치 결과에서 이름이 다를 수 있다.

> #### 2026년 11월 29일 · 설치할 네임스페이스
>
> 업데이트된 실습 환경에는 `argocd` 네임스페이스가 이미 있다. 설치할 위치를 정하는 `-n argocd`는 유지하고, 네임스페이스가 없을 때 만드는 `--create-namespace`는 생략한다.

## Part 4. 문제 해결 전략

### 두 명령에서 반복할 부분을 먼저 만든다

지문에서 `same version and configuration`을 읽으면 두 명령에 공통으로 넣을 부분부터 완성한다.

```text
argo/argo-cd -n argocd --version 8.6.4 --set crds.install=false
```

그다음 앞뒤에 무엇을 붙일지 정한다.

1. **파일을 만들 때** · 앞에 `helm template`을 붙이고 끝에 `> ~/argo-helm.yaml`을 붙인다.
2. **설치할 때** · 앞에 `helm install argocd`를 붙인다. 파일 저장 부분은 뺀다.

두 번째 명령을 만들 때 첫 명령을 불러와 고쳐 쓴다면 끝에 있는 `> ~/argo-helm.yaml`을 꼭 지운다. 그대로 두면 설치 결과 메시지가 앞서 저장한 YAML을 덮어쓸 수 있다.

### CRD를 끄는 설정이 기억나지 않을 때

`crds.install`은 Argo CD 차트가 정의한 설정이다. 다른 차트는 키 이름이 다를 수 있다. 이번에 사용할 버전의 기본 설정에서 확인한다.

```bash
helm show values argo/argo-cd --version 8.6.4 | less
```

`less` 화면에서 `/^crds:`를 입력하고 Enter를 누른다. 줄 맨 앞에 `crds:`가 있는 위치로 이동하면 그 아래의 `install: true`를 확인한다. `q`로 빠져나온 다음 `--set crds.install=false`를 작성한다.

**이미 옵션을 정확히 알고 있다면 이 조회는 생략해도 된다.** 중요한 것은 템플릿 생성과 설치 양쪽에 같은 설정을 넣는 것이다.

## Part 5. 공식 문서 탐색

명령의 순서가 헷갈리면 Helm 도움말을 열고, 차트 내부의 설정 이름이 헷갈리면 해당 버전의 기본값을 찾는다.

| 막힌 부분 | 어디에서 찾을까? |
| --- | --- |
| 저장소 이름과 주소의 순서 | [helm repo add](https://helm.sh/docs/helm/helm_repo_add/)에서 `helm repo add [NAME] [URL]`을 찾는다. |
| 특정 버전 검색 | [helm search repo](https://helm.sh/docs/helm/helm_search_repo/)에서 `--version`과 `--versions`를 비교한다. |
| 파일 생성 명령 | [helm template](https://helm.sh/docs/helm/helm_template/)에서 `helm template [NAME] [CHART]`를 찾는다. |
| 릴리스 이름의 위치 | [helm install](https://helm.sh/docs/helm/helm_install/)에서 `helm install [NAME] [CHART]`를 찾는다. |
| 차트에서 CRD 설치를 끄는 키 | [helm show values](https://helm.sh/docs/helm/helm_show_values/)로 설정을 확인하거나, 문제의 [Artifact Hub 차트 8.6.4](https://artifacthub.io/packages/helm/argo/argo-cd/8.6.4)에서 `crds.install`을 찾는다. |

**문서 적용 연습** · `helm show values`에서 아래 두 값이 함께 나온다. 지문이 `Configure the chart to not install CRDs`를 요구하면 어느 값을 바꿀까?

```yaml
crds:
  install: true
  keep: true
```

> **정답 및 해설** · `--set crds.install=false`를 사용한다. `install`은 차트의 CRD 설치 여부를 정한다. `keep`은 나중에 릴리스를 삭제할 때 CRD를 남길지 정하는 값이므로 이번에는 유지한다.

시험 중에는 Helm 공식 문서와 해당 문제의 Quick Reference를 이용한다. Artifact Hub와 Argo CD 문서는 이 지문의 Quick Reference에 포함되어 있다. GitHub의 차트 원본 링크는 복습용이다. [Linux Foundation 허용 자료](https://docs.linuxfoundation.org/tc-docs/certification/certification-resources-allowed)

2026년 12월 31일 확인 기준으로 [CKA 시험 환경](https://docs.linuxfoundation.org/tc-docs/certification/faq-cka-ckad-cks)은 Kubernetes v1.37, [Kubernetes 최신 릴리스](https://kubernetes.io/releases/)는 v1.38.0이다. 이 문제는 [CKA 커리큘럼](https://github.com/cncf/curriculum/blob/main/cka/README.md)의 Cluster Architecture, Installation & Configuration 영역 중 Helm을 활용한 클러스터 구성 요소 설치에 해당한다.

## Part 6. 실전 풀이

먼저 문제에서 지정한 호스트에 접속한다. `~/argo-helm.yaml`도 **접속한 호스트의 홈 디렉터리**에 저장해야 한다.

```bash
ssh cka0001
```

### 1단계. 저장소 등록 후 차트 이름 확인

```bash
helm repo add argo https://argoproj.github.io/argo-helm/
helm repo list
helm search repo argo
```

`helm repo list`에서는 `argo` 옆에 지문의 저장소 URL이 표시되는지 본다. `helm search repo argo`에서는 검색 결과의 `NAME` 열에서 `argo/argo-cd`를 찾는다.

검색 결과에 `8.6.4`보다 높은 차트 버전이 보여도 지문에서 지정한 버전을 유지한다.

### 2단계. Argo CD 템플릿을 파일로 저장

```bash
helm template argo/argo-cd -n argocd --version 8.6.4 --set crds.install=false > ~/argo-helm.yaml
```

`template` 다음에 곧바로 차트 이름이 온다. 릴리스 이름을 생략하더라도 `-n argocd`는 남긴다. `>`가 YAML을 파일에 저장하므로 정상 실행 시 화면에 긴 YAML이 나오지 않는다.

저장 결과를 확인하려면 다음 한 줄을 사용한다.

```bash
head ~/argo-helm.yaml
```

파일 앞부분에 `# Source:`, `apiVersion:`, `kind:` 같은 Kubernetes YAML 내용이 보이는지 살핀다. 생성 중 오류 메시지가 나왔다면 파일이 존재하더라도 내용이 비어 있을 수 있다.

### 3단계. 같은 차트와 설정으로 Argo CD 설치

```bash
helm install argocd argo/argo-cd -n argocd --version 8.6.4 --set crds.install=false
```

이번에는 `install` 바로 뒤에 릴리스 이름 `argocd`를 넣는다. `-n argocd`로 이미 준비된 네임스페이스를 지정한다.

**설치 성공 시 확인할 출력 예시**

```text
NAME: argocd
NAMESPACE: argocd
STATUS: deployed
```

`NAME`은 릴리스 이름이고 `NAMESPACE`는 설치된 위치다. 이 문제는 두 항목 모두 `argocd`로 지정했다.

### 4단계. 설치된 파드 확인

```bash
kubectl get -n argocd pods
```

`argocd` 네임스페이스에서 Argo CD 구성 요소의 파드가 생성됐는지 확인한다. 설치 직후에는 이미지를 내려받거나 컨테이너를 준비하는 데 시간이 걸릴 수 있다. 계속 실행되어야 하는 파드는 `STATUS`가 `Running`이고 `READY`가 `1/1`처럼 모두 채워졌는지 본다.

지문은 서버 UI 접속을 요구하지 않는다. 템플릿 파일을 저장했고 Helm 설치와 파드 상태를 확인했다면 여기서 마무리한다.

> #### 명령 순서가 기억나지 않을 때만 쓰는 도움말
>
> - **`helm -h`** · 사용할 수 있는 하위 명령을 찾는다.
> - **`helm repo add -h`** · 저장소 이름과 URL의 순서를 확인한다.
> - **`helm template -h`** · 파일 생성에 쓸 차트와 옵션의 위치를 본다.
> - **`helm install -h`** · 릴리스 이름과 차트 이름의 순서를 확인한다.

## Part 7. 능동적 복습

**1. 저장소를 `argo`로 등록했다. 왜 차트 이름은 `argo/argo-cd`라고 쓸까?**

> **정답 및 해설** · 슬래시 앞의 `argo`는 로컬에 등록한 저장소 이름이고, 뒤의 `argo-cd`는 그 저장소에서 설치할 패키지 이름이다.

**2. `helm template`으로 파일을 저장했다. 클러스터에 릴리스가 생겼을까?**

> **정답 및 해설** · 이 단계에서는 YAML 파일만 만들어진다. 클러스터에 `argocd` 릴리스를 만들려면 이어서 `helm install argocd argo/argo-cd`에 공통 옵션을 붙여 실행한다.

**3. 템플릿을 만들 때 `--set crds.install=false`를 넣었다. 실제 설치에서 생략해도 될까?**

> **정답 및 해설** · 두 명령은 독립적으로 차트를 읽는다. 템플릿 생성에 사용한 옵션이 다음 명령에 저장되지 않으므로 설치에서도 `--set crds.install=false`를 지정한다.

## Part 8. 실전 훈련

### 훈련 1. 저장소와 차트 버전 고르기

저장소를 `argo`로 등록했다. 다음은 차트 검색 결과에서 필요한 내용만 추린 예시다.

```text
NAME           CHART VERSION    APP VERSION
argo/argo-cd   8.6.4            v3.1.8
```

지문의 `Argo CD Helm chart version 8.6.4`를 보고 사용할 차트 이름과 버전 옵션을 적어 보자.

#### 정답 및 해설

```text
argo/argo-cd --version 8.6.4
```

`NAME`에서 차트 이름을 고르고 `CHART VERSION`에서 버전을 읽는다. `v3.1.8`은 이 차트에 표시된 앱 버전이다.

### 훈련 2. 차트의 기본 설정을 명령어로 바꾸기

CRD가 이미 설치돼 있다. 기본값이 다음과 같을 때, 생성과 설치에 공통으로 붙여야 할 옵션을 떠올려 보자.

```yaml
crds:
  install: true
```

#### 정답 및 해설

```text
--set crds.install=false
```

상위 키와 하위 키를 점으로 연결하고 값을 `false`로 바꾼다. `crds`의 마지막 `s`와 `install`의 철자를 확인한다.

### 훈련 3. 릴리스 이름과 네임스페이스 분리하기

이번 연습에서는 릴리스 이름을 `gitops`, 이미 존재하는 네임스페이스를 `tools`로 바꾼다. 차트 버전과 CRD 설정은 원문과 같다. 설치 명령을 작성해 보자.

#### 정답 및 해설

```bash
helm install gitops argo/argo-cd -n tools --version 8.6.4 --set crds.install=false
```

`install` 바로 뒤의 `gitops`는 릴리스 이름이다. `-n` 뒤의 `tools`는 설치 위치다. 두 값의 역할을 알면 원문에서 `argocd`가 두 번 나오는 이유도 설명할 수 있다.

### 훈련 4. 템플릿 명령을 설치 명령으로 고치기

`~/argo-helm.yaml`을 이미 올바르게 저장했다. 이전 명령에서 `template`만 `install`로 바꿨더니 다음과 같다. 실행하기 전에 **두 군데**를 어떻게 고쳐야 할까?

```text
helm install argo/argo-cd -n argocd --version 8.6.4 --set crds.install=false > ~/argo-helm.yaml
```

#### 정답 및 해설

```bash
helm install argocd argo/argo-cd -n argocd --version 8.6.4 --set crds.install=false
```

1. `install`과 차트 이름 사이에 지문이 지정한 릴리스 이름 `argocd`를 넣는다.
2. 끝의 `> ~/argo-helm.yaml`을 지운다. 셸은 명령을 실행하기 전에 출력 파일을 열기 때문에 설치가 실패해도 기존 파일 내용이 사라질 수 있다.

### 훈련 5. 지문만 보고 풀기

> You must connection to the correct host.  
> Failure to do so may result in a zero score.

```text
[candidate@base] $ ssh cka0001
```

**TASK**

> Install Argo CD in the cluster:
>
> Add the official Argo CD Helm repository with the name argo.  
> * Repository Path: `https://argoproj.github.io/argo-helm/`
>
> The Argo CD CRDs have already been pre-installed in the cluster.
>
> Generate a helm template of the Argo CD Helm chart version 8.6.4 for the argocd namespace and save it to `~/argo-helm.yaml`.
>
> Configure the chart to not install CRDs.
>
> Install Argo CD using Helm with release name argocd using the same version and configuration as used in the template 8.6.4.
>
> Install it in the argocd namespace and configure it to not install CRDs.
>
> You do not need to configure access to the Argo CD server UI.

#### 정답 및 해설

**① 지정된 호스트에 접속하고 저장소 등록**

```bash
ssh cka0001
helm repo add argo https://argoproj.github.io/argo-helm/
helm repo list
helm search repo argo
```

검색 결과에서 사용할 차트는 `argo/argo-cd`다.

**② 템플릿 생성 후 지정된 파일에 저장**

```bash
helm template argo/argo-cd -n argocd --version 8.6.4 --set crds.install=false > ~/argo-helm.yaml
```

템플릿 생성에는 별도의 릴리스 이름이 주어지지 않았다. `-n argocd`는 유지한다.

**③ Helm으로 설치**

```bash
helm install argocd argo/argo-cd -n argocd --version 8.6.4 --set crds.install=false
```

릴리스 이름은 `argocd`다. 이미 존재하는 네임스페이스에 같은 차트 버전과 CRD 설정으로 설치한다.

**④ 파드 상태 확인**

```bash
kubectl get -n argocd pods
```

Argo CD 파드가 준비됐는지 확인한다. UI 접속 설정은 하지 않는다.

## Part 9. 최종 복습

> #### 지문을 읽고 떠올릴 세 가지
>
> - **`Generate ... and save`** · `helm template`의 출력을 `> ~/argo-helm.yaml`로 저장한다.
> - **`Install ... with release name`** · `helm install argocd`로 시작한다.
> - **`same version and configuration`** · 차트, 네임스페이스, 버전, CRD 설정을 두 명령에 똑같이 넣는다.

- [ ] 지정된 `cka0001` 호스트에서 작업했다.
- [ ] 공식 저장소를 `argo`로 등록하고 `argo/argo-cd` 차트를 찾았다.
- [ ] 두 명령 모두 `-n argocd --version 8.6.4 --set crds.install=false`를 사용했다.
- [ ] `~/argo-helm.yaml`에 렌더링한 Kubernetes YAML을 저장했다.
- [ ] 기존 `argocd` 네임스페이스에 `argocd`라는 이름으로 Helm 릴리스를 설치했다.
- [ ] `kubectl get -n argocd pods`로 파드 상태를 확인했다.

**한 문장 복습** · 같은 차트와 설정을 두 번 사용한다. `helm template`으로 파일을 남기고 `helm install`로 릴리스를 만든다.
