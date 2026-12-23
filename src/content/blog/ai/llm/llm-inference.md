---
slug: llm-inference
topic: ai/llm
title: "LLM Inference & Serving"
description: "대규모 언어 모델의 추론과 서빙 아키텍처를 탐구합니다."
pubDate: 2026-12-17
category: "AI Engineering"
tags: [LLM, Inference, Latency]
---

두 챗봇이 모두 3초 만에 같은 길이의 답을 완성한다. 하나는 0.3초 뒤부터 천천히 답을 보여 주고, 다른 하나는 2초 동안 아무 반응이 없다가 빠르게 답을 내보낸다. 스트리밍 응답에서 이 차이를 어떻게 숫자로 표현할 수 있을까?

## 첫 토큰이 오기까지

요청을 보낸 시점부터 첫 번째 출력 토큰을 받기까지 걸린 시간을 **TTFT(Time to First Token)**라고 부른다. 서버의 대기열에서 보낸 시간, 입력 토큰을 처리하는 프리필 단계, 네트워크 지연 등이 여기에 포함된다.

## 첫 토큰 이후의 속도

첫 토큰을 받은 뒤에는 다음 토큰을 순차적으로 생성하는 디코딩 단계가 이어진다. 마지막 토큰까지 걸린 시간에서 TTFT를 빼고 토큰 사이의 간격 수로 나누면 평균 간격을 구할 수 있다.

```python
def mean_interval_ms(total_ms, first_token_ms, output_tokens):
    if output_tokens < 2:
        return None
    return (total_ms - first_token_ms) / (output_tokens - 1)
```

예시에서 두 응답이 각각 101개 토큰이라면 간격은 100개다.

| 응답 | 첫 토큰까지 | 평균 토큰 간격 | 전체 시간 |
| --- | ---: | ---: | ---: |
| A | 300 ms | 27 ms | 3,000 ms |
| B | 2,000 ms | 10 ms | 3,000 ms |

A는 첫 글자가 빨리 보이고, B는 출력이 시작된 뒤 더 빠르게 이어진다. 평균 간격이 같아도 중간에 긴 멈춤이 있을 수 있으므로 실제 도착 시각도 함께 기록하면 좋다.

## 서빙 환경에서 비교하기

먼저 입력 길이와 동시 요청 수를 고정해 기준값을 정한다. 다음에는 입력 길이만 늘려 TTFT가 어떻게 변하는지 확인한다. 같은 입력으로 동시 요청 수를 늘리는 실험은 따로 진행해야 대기열의 영향을 구분하기 쉽다.

측정 도구마다 첫 토큰을 계산에 포함하는 방식이 다를 수 있다. 이 글의 계산은 [NVIDIA의 추론 성능 지표 정의](https://docs.nvidia.com/nim/benchmarking/llm/latest/metrics.html)를 따른다.
