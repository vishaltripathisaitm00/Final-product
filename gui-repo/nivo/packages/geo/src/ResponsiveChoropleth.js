/*
 * This file is part of the nivo project.
 *
 * Copyright 2016-present, Raphaël Benitte.
 *
 * file that was distributed with this source code.
 */
import { ResponsiveWrapper } from '@nivo/core'
import Choropleth from './Choropleth'

const ResponsiveChoropleth = props => (
    <ResponsiveWrapper>
        {({ width, height }) => <Choropleth width={width} height={height} {...props} />}
    </ResponsiveWrapper>
)

export default ResponsiveChoropleth
