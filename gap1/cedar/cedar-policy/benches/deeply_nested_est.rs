/*
 *
 *
 *
 * Unless required by applicable law or agreed to in writing, software
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 */

use std::hint::black_box;

use cedar_policy::Policy;

use criterion::{criterion_group, criterion_main, Criterion};

#[expect(clippy::unwrap_used, reason = "benchmarking")]
pub fn deeply_nested_est(c: &mut Criterion) {
    let json_str = r#"
        {
            "conditions": [
              {
                "kind": "unless",
                "body": {
                  "==": {
                    "left": {
                      "is": [
                        {
                          ">": [
                            {
                              "==": {
                                "left": {
                                  "is": [
                                    {
                                      "+": [
                                        {
                                          ">": [
                                            {
                                              "is": [
                                                {
                                                  "[>": [
                                                    {},
                                                    {
                                                      ">=": {
                                                        "left": {
                                                          "icieaticPHHcPoHtmcPolissaticPolicHHH&HHHs": [],
                                                          "QtsaPolizciessatcPolicieHHHs": [
                                                            {
                                                              "==": {
                                                                "left": {
                                                                  "is": [
                                                                    {
                                                                      ">": [
                                                                        {
                                                                          "==": {
                                                                            "left": {
                                                                              "is": [
                                                                                {
                                                                                  "+": [
                                                                                    {
                                                                                      ">": [
                                                                                        {
                                                                                          "is": [
                                                                                            {
                                                                                              "[>": [
                                                                                                {},
                                                                                                {
                                                                                                  ">=": {
                                                                                                    "left": {
                                                                                                      "HHHHhHcPolictempHHHHmpHH:HHHHs": [],
                                                                                                      "QstaticPolicieaticPHHcPoHsieaticPHHcPoHtmcPolissaticPolicHHH&HHHs": [],
                                                                                                      "QtsaPolizciessatcPolicieHHHs": [
                                                                                                        {
                                                                                                          "==": {
                                                                                                            "left": {
                                                                                                              "is": [
                                                                                                                {
                                                                                                                  ">": [
                                                                                                                    {
                                                                                                                      "==": {
                                                                                                                        "left": {
                                                                                                                          "is": [
                                                                                                                            {
                                                                                                                              "+": [
                                                                                                                                {
                                                                                                                                  ">": [
                                                                                                                                    {
                                                                                                                                      "is": [
                                                                                                                                        {
                                                                                                                                          "[>": [
                                                                                                                                            {},
                                                                                                                                            {
                                                                                                                                              ">=": {
                                                                                                                                                "left": {
                                                                                                                                                  "HHHHhHcPolictempHHHHmpHH:HHHHs": [],
                                                                                                                                                  "QstaticPolicieaticPHHcPoHsaticPolicieaticPHHcPoHsieaticPHHcPoHtmcPolissaticPolicHHH&HHHs": [],
                                                                                                                                                  "QtsaPolizciessatcPolicieHHHs": [ ],
                                                                                                                                                  "Q?tHHHHHHHHHHHHmplates": {},
                                                                                                                                                  "": {},
                                                                                                                                                  "XtLHHHHHHHHHHHHHps2  \temHHclictempHHHHHHHs": [],
                                                                                                                                                  "QstatncPlictempHHHHHHHs": [],
                                                                                                                                                  "QstatncPolicieaticPHHHQstatmcPolicHHHHHHs": [],
                                                                                                                                                  "QstaPoliciessaticPolicHHHHHHs": [],
                                                                                                                                                  "QtsassatcPolicieHHHs": [],
                                                                                                                                                  "Q?tHHHHHHHHHHHHHHHHHHHmplates": {},
                                                                                                                                                  "XtLHHHHHHHHHHHHHHct]is": [ ]
                                                                                                                                                }
                                                                                                                                              }
                                                                                                                                            }
                                                                                                                                          ]
                                                                                                                                        }
                                                                                                                                      ]
                                                                                                                                    }
                                                                                                                                  ]
                                                                                                                                },
                                                                                                                                "-"
                                                                                                                              ]
                                                                                                                            }
                                                                                                                          ]
                                                                                                                        }
                                                                                                                      }
                                                                                                                    }
                                                                                                                  ]
                                                                                                                }
                                                                                                              ]
                                                                                                            }
                                                                                                          }
                                                                                                        }
                                                                                                      ],
                                                                                                      "Q?tHHHHHHHHHHHHmplates": {},
                                                                                                      "": {},
                                                                                                      "XtLHHHHHHHHHHHHHps2  \temHHclictempHHHHHHHs": [],
                                                                                                      "QstatncPol$cieaticPHHHQstatmcPolicHHHHHHs": [],
                                                                                                      "QstaPmliciessaticPolicHHHHHHs": [],
                                                                                                      "QtsassatcPolicieHHHs": [],
                                                                                                      "Q?tHHHHHHHHHHHHHHHHHHHmplates": {},
                                                                                                      "XtLHHHHHHHHHHHHHHct]is": [ ]
                                                                                                    }
                                                                                                  }
                                                                                                }
                                                                                              ]
                                                                                            }
                                                                                          ]
                                                                                        }
                                                                                      ]
                                                                                    },
                                                                                    "-"
                                                                                  ]
                                                                                }
                                                                              ]
                                                                            }
                                                                          }
                                                                        }
                                                                      ]
                                                                    }
                                                                  ]
                                                                }
                                                              }
                                                            }
                                                          ],
                                                          "Q?tHHHHHHHHHHHHmplates": {},
                                                          "": {},
                                                          "XtLHHHHHHHHHHHHHps2  \temHHct]is": [ ]
                                                        }
                                                      }
                                                    }
                                                  ]
                                                }
                                              ]
                                            }
                                          ]
                                        },
                                        "-"
                                      ]
                                    }
                                  ]
                                }
                              }
                            }
                          ]
                        }
                      ]
                    }
                  }
                }
              }
            ]
          }
    "#;

    c.bench_function("Policy::from_json", |b| {
        b.iter(|| {
            let _ = Policy::from_json(
                None,
                black_box(serde_json::from_str(black_box(json_str)).unwrap()),
            );
        })
    });
}

criterion_group!(benches, deeply_nested_est);
criterion_main!(benches);
