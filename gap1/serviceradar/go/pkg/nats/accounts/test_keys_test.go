/*
 *
 *
 *
 * Unless required by applicable law or agreed to in writing, software
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 */

package accounts

import (
	"sync"
	"testing"

	"github.com/nats-io/nkeys"
)

const testOperatorSeed = "SOAAFY5ZRTNXZC3KR3DIGXIF2CNEXXT3XPHRW2SMVS7WDDSZEOMAU3HDNY"
const testAccountSeed = "SAAHPPNBNGJS55UFJ25VHHOKBBXFTZRFMOKVOIMD6E23SUDADM2YUDRNRE"

//nolint:gochecknoglobals // test-only globals for sync.Once caching pattern
var (
	testOperatorOnce sync.Once
	testOperator     *Operator
	testOperatorErr  error
)

// newTestOperator returns a cached operator to avoid repeated key generation in tests.
func newTestOperator(t *testing.T) *Operator {
	t.Helper()

	testOperatorOnce.Do(func() {
		testOperator, testOperatorErr = NewOperator(&OperatorConfig{
			Name:         "test-operator",
			OperatorSeed: testOperatorSeed,
		})
	})

	if testOperatorErr != nil {
		t.Fatalf("NewOperator() error = %v", testOperatorErr)
	}

	return testOperator
}

func testOperatorPublicKey(t *testing.T) string {
	t.Helper()

	return publicKeyFromSeed(t, testOperatorSeed)
}

func testAccountPublicKey(t *testing.T) string {
	t.Helper()

	return publicKeyFromSeed(t, testAccountSeed)
}

func publicKeyFromSeed(t *testing.T, seed string) string {
	t.Helper()

	kp, err := nkeys.FromSeed([]byte(seed))
	if err != nil {
		t.Fatalf("nkeys.FromSeed() error = %v", err)
	}

	pubKey, err := kp.PublicKey()
	if err != nil {
		t.Fatalf("kp.PublicKey() error = %v", err)
	}

	return pubKey
}
