/*
 *
 *
 *
 * Unless required by applicable law or agreed to in writing, software
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 */

package core

import (
	"testing"

	"github.com/stretchr/testify/assert"
)

func TestRingBuffer_WriteAndDrain(t *testing.T) {
	rb := NewRingBuffer[float64](5)

	// Write 3 values
	rb.Write(1.1)
	rb.Write(2.2)
	rb.Write(3.3)

	assert.Equal(t, 3, rb.Count())

	// Drain
	values := rb.Drain()
	assert.Len(t, values, 3)
	assert.Equal(t, []float64{1.1, 2.2, 3.3}, values)
	assert.Equal(t, 0, rb.Count())
}

func TestRingBuffer_Overflow(t *testing.T) {
	rb := NewRingBuffer[float64](3)

	// Write 5 values (overflows by 2)
	rb.Write(1.1)
	rb.Write(2.2)
	rb.Write(3.3)
	rb.Write(4.4)
	rb.Write(5.5)

	assert.Equal(t, 3, rb.Count())

	// Should contain the last 3 values
	values := rb.Drain()
	assert.Equal(t, []float64{3.3, 4.4, 5.5}, values)
}

func TestRingBuffer_PartialDrainAndRefill(t *testing.T) {
	rb := NewRingBuffer[float64](5)

	rb.Write(1.1)
	rb.Write(2.2)

	values := rb.Drain()
	assert.Len(t, values, 2)

	rb.Write(3.3)
	rb.Write(4.4)

	values = rb.Drain()
	assert.Equal(t, []float64{3.3, 4.4}, values)
}

func TestRingBuffer_DrainClearsRetainedSlots(t *testing.T) {
	rb := NewRingBuffer[*int](3)
	first := 1
	second := 2

	rb.Write(&first)
	rb.Write(&second)

	values := rb.Drain()
	assert.Len(t, values, 2)
	assert.Nil(t, rb.values[0])
	assert.Nil(t, rb.values[1])
}

func TestRingBuffer_EmptyDrain(t *testing.T) {
	rb := NewRingBuffer[float64](5)
	values := rb.Drain()
	assert.Nil(t, values)
}

func TestRingBuffer_ZeroCapacityNoop(t *testing.T) {
	assert.NotPanics(t, func() {
		rb := NewRingBuffer[int](0)
		assert.Equal(t, 0, rb.Capacity())
		assert.Equal(t, 0, rb.Count())

		rb.Write(1)
		assert.Equal(t, 0, rb.Count())

		assert.Nil(t, rb.Drain())
		assert.Nil(t, rb.Snapshot())

		rb.WalkReverse(func(_ int) bool { return true })
	})
}
