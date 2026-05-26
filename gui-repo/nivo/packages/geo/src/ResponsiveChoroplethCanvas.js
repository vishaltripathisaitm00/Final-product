/*
 * This file is part of the nivo project.
 *
 * Copyright 2016-present, Raphaël Benitte.
 *
 * file that was distributed with this source code.
 */
import { ResponsiveWrapper } from '@nivo/core'
import ChoroplethCanvas from './ChoroplethCanvas'

const ResponsiveChoroplethCanvas = props => (
    <ResponsiveWrapper>
        {({ width, height }) => <ChoroplethCanvas width={width} height={height} {...props} />}
    </ResponsiveWrapper>
)

export default ResponsiveChoroplethCanvas
