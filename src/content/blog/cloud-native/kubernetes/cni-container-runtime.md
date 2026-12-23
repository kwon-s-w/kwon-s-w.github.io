---
slug: cni-container-runtime
topic: cloud-native/kubernetes
title: "Understanding Container Runtime and CNI"
description: "컨테이너 런타임과 CNI의 역할을 이해하고 Kubernetes 네트워크 구조를 정리합니다."
pubDate: 2026-12-19
category: "Kubernetes"
tags:
  - Kubernetes
  - Container Runtime
  - CNI
draft: false
---

하나의 파드에 웹 서버와 로그 수집기를 함께 배치했다. 웹 서버는 `8080` 포트에서 요청을 받고, 로그 수집기는 `localhost:8080`으로 서버 상태를 조회한다. 두 컨테이너가 서로 다른 프로세스로 실행되는데 어떻게 같은 주소를 사용할 수 있을까?

## 파드가 네트워크를 공유하는 방식

일반적인 리눅스 파드에서는 컨테이너들이 같은 네트워크 네임스페이스를 사용한다. 네트워크 인터페이스와 IP 주소, 포트 공간을 공유하기 때문에 같은 파드 안에서는 루프백 주소로 서로 통신할 수 있다.

이 구조에는 제약도 있다. 웹 서버가 이미 `0.0.0.0:8080`에서 TCP 연결을 기다리고 있다면, 로그 수집기까지 같은 주소와 포트를 일반적인 방식으로 열려고 할 때 충돌이 발생한다.

## 런타임과 CNI가 만나는 지점

### kubelet에서 런타임까지

노드의 kubelet은 CRI(Container Runtime Interface)를 통해 containerd 같은 런타임에 파드의 실행 환경인 샌드박스를 만들어 달라고 요청한다. 런타임은 이후 같은 파드에 속한 컨테이너들이 이 네트워크 환경을 함께 사용하도록 연결한다.

### 네트워크 설정을 맡는 플러그인

CNI(Container Network Interface)는 런타임이 네트워크 플러그인을 호출할 때 따르는 규약이다. 일반적인 CNI 구성에서는 런타임이 샌드박스를 준비하면서 플러그인에 `ADD`를 요청한다. 플러그인은 설정에 따라 인터페이스를 연결하고 IP 주소와 경로를 구성한다. IP 할당을 다른 플러그인에 위임할 수도 있다.

## 같은 파드인지 확인하기

예를 들어 `web` 파드에 `server`와 `collector`라는 컨테이너가 있다고 하자. 두 이미지에 `readlink`가 있다면 다음 명령으로 각 프로세스의 네트워크 네임스페이스를 확인할 수 있다.

```bash
kubectl exec web -c server -- readlink /proc/self/ns/net
kubectl exec web -c collector -- readlink /proc/self/ns/net
```

두 결과가 모두 `net:[4026532500]`처럼 같은 번호를 가리키면 두 프로세스가 같은 네트워크 네임스페이스에 속한다. 실제 번호는 실행 환경마다 다르다.

로그 수집기를 별도 파드로 옮기면 `localhost`는 이제 수집기 자신의 파드를 가리킨다. 이때는 웹 서버 앞에 Service를 두고 수집기의 접속 주소를 해당 Service의 DNS 이름으로 바꾸면 된다.

## 참고 자료

- [Kubernetes의 파드와 네트워크 공유](https://kubernetes.io/docs/concepts/workloads/pods/#pod-networking)
- [CNI 명세와 플러그인 실행 과정](https://www.cni.dev/docs/spec/)
